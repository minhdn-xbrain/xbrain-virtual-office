import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { RoomEventRevisions } from '../realtime/RoomEventRevisions';

test('room event revisions are durable, monotonic, and scoped to the event stream', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const sql = {
      exec(statement: string, ...args: (string | number)[]) {
        const rows = db.prepare(statement).all(...args);
        return { toArray: () => rows };
      },
    } as unknown as Pick<SqlStorage, 'exec'>;
    const revisions = new RoomEventRevisions(sql);
    const announcement = { type: 'OFFICE_ANNOUNCEMENT_UPDATED', revision: 11 } as const;
    const desk = { type: 'DESK_LAYOUT_UPDATED', deskId: 'desk-a', layout: null, revision: 5 } as const;
    assert.equal(revisions.accept(announcement), true);
    assert.equal(revisions.accept(desk), true);
    assert.equal(revisions.accept({ ...desk, deskId: 'desk-b', revision: 2 }), true);
    assert.equal(revisions.accept({ type: 'OFFICE_MOMENTS_UPDATED', moments: [], revision: 1 }), true);

    const resumed = new RoomEventRevisions(sql);
    assert.equal(resumed.accept(announcement), false);
    assert.equal(resumed.accept({ ...announcement, revision: 10 }), false);
    assert.equal(resumed.accept({ ...announcement, revision: 12 }), true);
    assert.equal(resumed.accept(desk), false);
    assert.equal(resumed.accept({ ...desk, revision: 6 }), true);
  } finally {
    db.close();
  }
});
