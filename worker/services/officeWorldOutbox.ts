import type { OfficeWorldState } from '../../src/kernel/ports/officeSave';
import { serverMessage } from '../../shared/multiplayer/protocol/messages';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import type { PersistenceEvent } from '../realtime/RoomEventRevisions';

export type OfficeWorldEvent = Exclude<PersistenceEvent, { type: 'GIFT_RECEIVED' }>;

export function officeWorldNoticeWrites(
  db: D1Database,
  before: OfficeWorldState,
  after: OfficeWorldState,
  revision: number,
): D1PreparedStatement[] {
  const events: OfficeWorldEvent[] = [];
  const deskIds = new Set([...Object.keys(before.deskLayouts), ...Object.keys(after.deskLayouts)]);
  for (const deskId of deskIds) {
    const layout = after.deskLayouts[deskId] ?? null;
    if (JSON.stringify(before.deskLayouts[deskId] ?? null) !== JSON.stringify(layout)) {
      events.push({ type: 'DESK_LAYOUT_UPDATED', deskId, layout, revision });
    }
  }
  if (JSON.stringify(before.communityGoal) !== JSON.stringify(after.communityGoal)) {
    events.push({ type: 'COMMUNITY_GOAL_UPDATED', goal: after.communityGoal, revision });
  }
  if (JSON.stringify(before.officeMoments) !== JSON.stringify(after.officeMoments)) {
    events.push({ type: 'OFFICE_MOMENTS_UPDATED', moments: after.officeMoments ?? [], revision });
  }
  return events.length
    ? [
        db
          .prepare('INSERT INTO office_world_outbox (revision, events_json) VALUES (?, ?)')
          .bind(revision, JSON.stringify(events)),
      ]
    : [];
}

export async function flushOfficeWorldOutbox(
  db: D1Database,
  publish: (events: OfficeWorldEvent[]) => Promise<void>,
  revision?: number,
): Promise<void> {
  const query =
    revision === undefined
      ? db.prepare('SELECT revision, events_json FROM office_world_outbox ORDER BY revision LIMIT 100')
      : db.prepare('SELECT revision, events_json FROM office_world_outbox WHERE revision = ?').bind(revision);
  const { results } = await query.all<{ revision: number; events_json: string }>();
  const events: OfficeWorldEvent[] = [];
  const revisions: number[] = [];
  for (const row of results) {
    try {
      const body: unknown = JSON.parse(row.events_json);
      if (!Array.isArray(body) || !body.length) throw new Error('Invalid office world event batch');
      const batch = body.map((entry: unknown) => {
        if (typeof entry !== 'object' || entry === null) throw new Error('Invalid office world event');
        const { v: _version, ...event } = serverMessage.parse({ ...entry, v: ROOM_PROTOCOL_VERSION });
        if (
          (event.type !== 'DESK_LAYOUT_UPDATED' &&
            event.type !== 'COMMUNITY_GOAL_UPDATED' &&
            event.type !== 'OFFICE_MOMENTS_UPDATED') ||
          event.revision !== row.revision
        )
          throw new Error('Invalid office world event');
        return event;
      });
      for (const event of batch) events.push(event);
      revisions.push(row.revision);
    } catch (error) {
      console.error('Invalid office world update', {
        revision: row.revision,
        error: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }
  if (!events.length) return;
  try {
    await publish(events);
    await db
      .prepare('DELETE FROM office_world_outbox WHERE revision IN (SELECT value FROM json_each(?))')
      .bind(JSON.stringify(revisions))
      .run();
  } catch (error) {
    console.warn('Undelivered office world update', {
      oldestRevision: revisions[0],
      latestRevision: revisions.at(-1),
      count: revisions.length,
      error: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}
