import {
  validCampaignRequest,
  type GiftCampaignSchedule,
  type GiftCampaignScheduleSummary,
} from '../../src/kernel/types/giftCampaignSchedule';

const columns =
  'campaign_id AS id, due_at AS at, created_at AS createdAt, recipient_count AS recipientCount, status, completed_at AS completedAt, error_vi AS errorVi';
export async function findCampaignSchedule(db: D1Database, id: string): Promise<GiftCampaignSchedule | null> {
  const row = await db
    .prepare(
      `SELECT ${columns}, owner_id AS ownerId, request_json AS payload FROM gift_campaign_schedules WHERE campaign_id = ?`,
    )
    .bind(id)
    .first<GiftCampaignScheduleSummary & { ownerId: string; payload: string }>();
  if (!row) return null;
  const { payload, ...rest } = row;
  const request: unknown = JSON.parse(payload);
  if (!validCampaignRequest(request) || request.campaignId !== rest.id)
    throw new Error('Invalid persisted campaign schedule');
  return { ...rest, request };
}
export async function listCampaignSchedules(db: D1Database, owner: string): Promise<GiftCampaignScheduleSummary[]> {
  const rows = await db
    .prepare(
      `SELECT ${columns} FROM gift_campaign_schedules WHERE owner_id = ?
    ORDER BY status = 'scheduled' DESC, due_at DESC, campaign_id LIMIT 100`,
    )
    .bind(owner)
    .all<GiftCampaignScheduleSummary>();
  return rows.results;
}
export function campaignScheduleWrite(
  db: D1Database,
  previous: GiftCampaignSchedule | null,
  row: GiftCampaignSchedule,
) {
  return !previous
    ? db
        .prepare(
          `INSERT INTO gift_campaign_schedules (campaign_id, owner_id, due_at, created_at,
    recipient_count, request_json, status, completed_at, error_vi) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          row.id,
          row.ownerId,
          row.at,
          row.createdAt,
          row.recipientCount,
          JSON.stringify(row.request),
          row.status,
          row.completedAt,
          row.errorVi,
        )
    : db
        .prepare('UPDATE gift_campaign_schedules SET status = ?, completed_at = ?, error_vi = ? WHERE campaign_id = ?')
        .bind(row.status, row.completedAt, row.errorVi, row.id);
}
