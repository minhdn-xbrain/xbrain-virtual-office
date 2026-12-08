import type { SantaRecord, SantaWrite } from '../../shared/office/secretSantaOperation';
import { summarizeSanta, type SantaState } from '../../src/modules/social/domain/secretSanta';

const select = 'SELECT campaign_id AS id, phase, revision, state_json AS stateJson FROM secret_santa_campaigns';
type CampaignRow = { id: string; phase: SantaState['phase']; revision: number; stateJson: string };
function readRow(row: CampaignRow): SantaRecord {
  const state: SantaState = JSON.parse(row.stateJson);
  if (
    state.id !== row.id ||
    state.phase !== row.phase ||
    !Array.isArray(state.participants) ||
    !Array.isArray(state.assignments)
  ) {
    throw new Error('Invalid Secret Santa campaign record');
  }
  return { state, revision: row.revision };
}

export async function findSantaCampaign(db: D1Database, id: string): Promise<SantaRecord | null> {
  const row = await db
    .prepare(select + ' WHERE campaign_id = ?')
    .bind(id)
    .first<CampaignRow>();
  return row ? readRow(row) : null;
}

/** Do not send raw assignment records to any client. */
export async function listSantaCampaigns(db: D1Database, employeeId: string) {
  const { results } = await db
    .prepare(select + " WHERE phase <> 'cancelled' ORDER BY enrollment_deadline DESC, campaign_id LIMIT 50")
    .all<CampaignRow>();
  return results.map(readRow).map(({ state }) => summarizeSanta(state, employeeId));
}

/** Append to the SAME atomic D1 batch as gift, wallet, escrow and outbox writes. */
export function santaWrites(db: D1Database, write: SantaWrite): D1PreparedStatement[] {
  const { state, revision } = write.next;
  const json = JSON.stringify(state);
  const main =
    write.expectedRevision === null
      ? db
          .prepare(
            'INSERT INTO secret_santa_campaigns (campaign_id, owner_id, phase, revision, enrollment_deadline, state_json) VALUES (?, ?, ?, ?, ?, ?)',
          )
          .bind(state.id, state.ownerId, state.phase, revision, state.enrollmentDeadline, json)
      : db
          .prepare(
            `INSERT INTO secret_santa_campaigns (campaign_id, owner_id, phase, revision, enrollment_deadline, state_json)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (campaign_id) DO UPDATE SET phase = excluded.phase, revision = excluded.revision,
        state_json = CASE WHEN secret_santa_campaigns.revision = ? THEN excluded.state_json ELSE NULL END`,
          )
          .bind(state.id, state.ownerId, state.phase, revision, state.enrollmentDeadline, json, write.expectedRevision);
  const binding = write.binding;
  return binding
    ? [
        main,
        db
          .prepare(
            `INSERT INTO secret_santa_gifts (gift_id, campaign_id, sender_id, recipient_id)
    VALUES (?, ?, ?, ?)`,
          )
          .bind(binding.giftId, binding.campaignId, binding.senderId, binding.recipientId),
      ]
    : [main];
}
