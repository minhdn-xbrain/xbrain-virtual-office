import type { Env } from '../env';
import { employeeUser, type EmployeeRow } from './auth';
import { submitCommand } from './officeCommands';
import { resolveOffice } from '../realtime/roomRegistry';
import { automaticCampaignDeliveryEnabled } from './campaignDelivery';
import { flushOfficeWorldOutbox } from './officeWorldOutbox';
import { flushPrivateProfileOutbox } from './privateProfileOutbox';

const MAX_EXPIRED_HOLDS_PER_SWEEP = 40;
const MAX_DUE_CAMPAIGNS_PER_SWEEP = 20;

function logSweep(job: string, at: number, oldestDue: number, processed: number, failed: number, hasMore: boolean) {
  console.log(
    JSON.stringify({
      event: 'commerce_maintenance',
      job,
      oldestDueAgeMs: Math.max(0, at - oldestDue),
      processed,
      failed,
      hasMore,
    }),
  );
}

export async function settleExpiredCommerceHolds(db: D1Database, timeZone?: string) {
  const at = Date.now();
  const due = await db
    .prepare(
      `
    SELECT 'gift' AS kind, gift_id AS object_id, sender_id AS player_id, expires_at FROM asset_gifts
      WHERE status = 'pending' AND expires_at <= ?
    UNION ALL
    SELECT 'market' AS kind, listing_id AS object_id, seller_id AS player_id, expires_at FROM marketplace_listings
      WHERE status = 'open' AND expires_at <= ?
    ORDER BY expires_at, kind, object_id LIMIT ?
  `,
    )
    .bind(at, at, MAX_EXPIRED_HOLDS_PER_SWEEP + 1)
    .all<{ kind: 'gift' | 'market'; object_id: string; player_id: string; expires_at: number }>();
  let failed = 0;
  const batch = due.results.slice(0, MAX_EXPIRED_HOLDS_PER_SWEEP);
  for (const entry of batch) {
    try {
      const employee = await db
        .prepare('SELECT * FROM employee_accounts WHERE id = ?')
        .bind(entry.player_id)
        .first<EmployeeRow>();
      if (!employee) throw new Error('Employee record unavailable');
      // Internal delivery of an expired hold. The command only returns escrow to its existing owner.
      const user = employeeUser(employee);
      const idempotencyKey = `@commerce-expiry:${entry.kind}:${entry.object_id}`;
      const { result } = await submitCommand(
        db,
        { user, authorityId: 'commerce-expiry', timeZone },
        entry.kind === 'gift'
          ? {
              type: 'SETTLE_ASSET_GIFT',
              payload: { giftId: entry.object_id, decision: 'reclaim-expired' },
              idempotencyKey,
            }
          : {
              type: 'SETTLE_MARKET_ITEM',
              payload: { listingId: entry.object_id, decision: 'reclaim-expired' },
              idempotencyKey,
            },
      );
      if (!result.ok) failed += 1;
    } catch {
      failed += 1;
    }
  }
  if (batch.length)
    logSweep(
      'expired_holds',
      at,
      batch[0].expires_at,
      batch.length - failed,
      failed,
      due.results.length > batch.length,
    );
}

export async function deliverScheduledGiftCampaigns(db: D1Database, timeZone?: string, at = Date.now()) {
  const due = await db
    .prepare(
      `SELECT campaign_id AS id, owner_id AS owner, due_at FROM gift_campaign_schedules
    WHERE status = 'scheduled' AND due_at <= ? ORDER BY due_at, campaign_id LIMIT ?`,
    )
    .bind(at, MAX_DUE_CAMPAIGNS_PER_SWEEP + 1)
    .all<{ id: string; owner: string; due_at: number }>();
  let failed = 0;
  const batch = due.results.slice(0, MAX_DUE_CAMPAIGNS_PER_SWEEP);
  for (const campaign of batch) {
    try {
      const employee = await db
        .prepare('SELECT * FROM employee_accounts WHERE id = ?')
        .bind(campaign.owner)
        .first<EmployeeRow>();
      if (!employee || !employee.is_admin || employee.status !== 'active') {
        await db
          .prepare(
            `UPDATE gift_campaign_schedules SET status = 'failed', completed_at = ?, error_vi = ?
          WHERE campaign_id = ? AND status = 'scheduled' AND NOT EXISTS (
            SELECT 1 FROM employee_accounts WHERE id = owner_id AND status = 'active' AND is_admin = 1
          )`,
          )
          .bind(at, 'Tài khoản lập lịch không còn quyền phát quà.', campaign.id)
          .run();
        continue;
      }
      const { result } = await submitCommand(
        db,
        { user: employeeUser(employee), authorityId: 'campaign-scheduler', timeZone },
        {
          type: 'MANAGE_GIFT_CAMPAIGN',
          payload: { action: 'deliver', id: campaign.id },
          idempotencyKey: `@campaign:deliver:${campaign.id}`,
        },
      );
      if (!result.ok) failed += 1;
    } catch {
      failed += 1;
    }
  }
  if (batch.length)
    logSweep(
      'scheduled_campaigns',
      at,
      batch[0].due_at,
      batch.length - failed,
      failed,
      due.results.length > batch.length,
    );
}

export async function reconcileExpiredCommerce(
  env: Pick<Env, 'DB' | 'OFFICE_ROOM' | 'OFFICE_BUSINESS_TIME_ZONE' | 'GIFT_CAMPAIGN_AUTOMATIC_DELIVERY'>,
) {
  const jobs: [string, () => Promise<void>][] = [
    ['expired_holds', () => settleExpiredCommerceHolds(env.DB, env.OFFICE_BUSINESS_TIME_ZONE)],
  ];
  if (automaticCampaignDeliveryEnabled(env)) {
    jobs.push(['scheduled_campaigns', () => deliverScheduledGiftCampaigns(env.DB, env.OFFICE_BUSINESS_TIME_ZONE)]);
  }
  jobs.push(
    [
      'private_profile_outbox',
      () =>
        flushPrivateProfileOutbox(env.DB, (playerId, revision) =>
          resolveOffice(env).invalidatePrivateProfile(playerId, revision),
        ),
    ],
    [
      'office_world_outbox',
      () => flushOfficeWorldOutbox(env.DB, (events) => resolveOffice(env).publishCommittedWorldEvents(events)),
    ],
  );
  const failures: unknown[] = [];
  for (const [job, run] of jobs) {
    try {
      await run();
    } catch (error) {
      failures.push(error);
      console.error('Commerce maintenance job failed', {
        job,
        error: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Commerce maintenance failed');
}
