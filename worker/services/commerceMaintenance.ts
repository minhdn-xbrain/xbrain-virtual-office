import type { Env } from '../env';
import { employeeUser, type EmployeeRow } from './auth';
import { submitCommand } from './officeCommands';
import { resolveOffice } from '../realtime/roomRegistry';
import { flushPrivateProfileOutbox } from './privateProfileOutbox';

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
    ORDER BY expires_at LIMIT 40
  `,
    )
    .bind(at, at)
    .all<{ kind: 'gift' | 'market'; object_id: string; player_id: string }>();
  for (const entry of due.results) {
    try {
      const employee = await db
        .prepare('SELECT * FROM employee_accounts WHERE id = ?')
        .bind(entry.player_id)
        .first<EmployeeRow>();
      if (!employee) continue;
      // Internal delivery of an expired hold. The command only returns escrow to its existing owner.
      const user = employeeUser(employee);
      const idempotencyKey = `@commerce-expiry:${entry.kind}:${entry.object_id}`;
      await submitCommand(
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
    } catch {
      // A simultaneous settlement will already be reflected on the next sweep.
      console.warn('Unable to reconcile an expired commerce hold');
    }
  }
}

export async function deliverScheduledGiftCampaigns(db: D1Database, timeZone?: string, at = Date.now()) {
  const due = await db
    .prepare(
      `SELECT campaign_id AS id, owner_id AS owner FROM gift_campaign_schedules
    WHERE status = 'scheduled' AND due_at <= ? ORDER BY due_at, campaign_id LIMIT 20`,
    )
    .bind(at)
    .all<{ id: string; owner: string }>();
  for (const campaign of due.results) {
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
      await submitCommand(
        db,
        { user: employeeUser(employee), authorityId: 'campaign-scheduler', timeZone },
        {
          type: 'MANAGE_GIFT_CAMPAIGN',
          payload: { action: 'deliver', id: campaign.id },
          idempotencyKey: `@campaign:deliver:${campaign.id}`,
        },
      );
    } catch {
      // Resolved commands are idempotent; a concurrent cancellation can safely win.
      console.warn('Unable to process a scheduled asset gift campaign');
    }
  }
}

export async function reconcileExpiredCommerce(env: Env) {
  await settleExpiredCommerceHolds(env.DB, env.OFFICE_BUSINESS_TIME_ZONE);
  await deliverScheduledGiftCampaigns(env.DB, env.OFFICE_BUSINESS_TIME_ZONE);
  const room = resolveOffice(env);
  await flushPrivateProfileOutbox(env.DB, (playerId, revision) => room.invalidatePrivateProfile(playerId, revision));
}
