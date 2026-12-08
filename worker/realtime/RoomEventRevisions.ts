import type { RoomEvent } from '../../shared/multiplayer/protocol/messages';

export type PersistenceEvent = Extract<
  RoomEvent,
  { type: 'DESK_LAYOUT_UPDATED' | 'GIFT_RECEIVED' | 'COMMUNITY_GOAL_UPDATED' | 'OFFICE_MOMENTS_UPDATED' }
>;

export type SharedRoomEvent =
  Exclude<PersistenceEvent, { type: 'GIFT_RECEIVED' }> | Extract<RoomEvent, { type: 'OFFICE_ANNOUNCEMENT_UPDATED' }>;

/** Persists the latest published revision per shared room event stream across hibernation. */
export class RoomEventRevisions {
  constructor(private readonly sql: Pick<SqlStorage, 'exec'>) {}

  ensureTable(): void {
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS office_event_revision (event_key TEXT PRIMARY KEY, revision INTEGER NOT NULL)',
    );
  }

  accept(event: SharedRoomEvent): boolean {
    this.ensureTable();
    const key =
      event.type === 'DESK_LAYOUT_UPDATED'
        ? `desk:${event.deskId}`
        : event.type === 'OFFICE_MOMENTS_UPDATED'
          ? 'moments'
          : event.type === 'OFFICE_ANNOUNCEMENT_UPDATED'
            ? 'announcement'
            : 'community';
    return (
      this.sql
        .exec(
          `
      INSERT INTO office_event_revision VALUES (?, ?) ON CONFLICT(event_key) DO UPDATE SET revision = excluded.revision
      WHERE excluded.revision > office_event_revision.revision RETURNING revision
    `,
          key,
          event.revision,
        )
        .toArray().length > 0
    );
  }
}
