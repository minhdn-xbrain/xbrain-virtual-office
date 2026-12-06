import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createLocalOfficePersistence } from '../app/localPersistence';
import {
  clearOfficeSession,
  hydrateOfficeSession,
  readOfficeSnapshot,
  refreshOfficeSession,
} from '../app/officeSession';
import { persistenceAdapter, setPersistenceAdapter } from '../app/persistenceAdapter';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from '../app/persistenceDefaults';
import type { OfficeSnapshot } from '../kernel/ports/officeSave';
import type { PersistencePort } from '../kernel/ports/PersistencePort';
import type { SessionUser } from '../kernel/types/identity';

const initialTime = Date.UTC(2026, 11, 6, 3);
const user = (name: string): SessionUser => ({
  id: `guest:${name}`,
  displayName: name,
  accountType: 'guest',
  roles: ['guest'],
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
  createdAt: initialTime,
});

function snapshot(actorId: string, revision: number, announcementMessage: string): OfficeSnapshot {
  const at = initialTime + revision;
  return {
    profile: createEphemeralGuestProfile(actorId, at),
    world: { ...createDefaultOfficeWorldState(false, at), announcementMessage },
    revision,
    serverTimestamp: at,
  };
}

function deferRead() {
  let resolve!: (value: OfficeSnapshot) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<OfficeSnapshot>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

function controlReads(t: TestContext, loadSnapshot: (actorId: string) => Promise<OfficeSnapshot>) {
  const previous = persistenceAdapter;
  const adapter: PersistencePort = createLocalOfficePersistence({ storage: null });
  adapter.loadSnapshot = loadSnapshot;
  setPersistenceAdapter(adapter);
  t.after(() => {
    clearOfficeSession();
    setPersistenceAdapter(previous);
  });
}

test('a queued office refresh still applies the latest snapshot if the first read fails', async (t) => {
  const actor = user('active');
  const failedRead = deferRead();
  const calls: string[] = [];
  controlReads(t, (actorId) => {
    calls.push(actorId);
    if (calls.length === 1) return Promise.resolve(snapshot(actorId, 1, 'initial'));
    if (calls.length === 2) return failedRead.promise;
    assert.equal(calls.length, 3, 'one coalesced follow-up read is sufficient');
    return Promise.resolve(snapshot(actorId, 2, 'newest'));
  });
  await hydrateOfficeSession(actor);

  const first = refreshOfficeSession();
  const queued = refreshOfficeSession();
  const extraQueued = refreshOfficeSession();
  const settled = Promise.allSettled([first, queued, extraQueued]);
  assert.deepEqual(calls, [actor.id, actor.id], 'concurrent refreshes must coalesce while a read is running');

  failedRead.reject(new Error('transient snapshot failure'));

  const outcomes = await settled;
  assert.deepEqual(
    outcomes.map(({ status }) => status),
    ['fulfilled', 'fulfilled', 'fulfilled'],
  );
  assert.deepEqual(calls, [actor.id, actor.id, actor.id]);
  assert.equal(readOfficeSnapshot().world.announcementMessage, 'newest');
});

test('an office refresh without a queued invalidation rejects instead of retrying indefinitely', async (t) => {
  const actor = user('active');
  const failure = new Error('snapshot unavailable');
  let calls = 0;
  controlReads(t, async (actorId) => {
    calls++;
    if (calls === 1) return snapshot(actorId, 1, 'initial');
    if (calls === 2) throw failure;
    assert.equal(calls, 3, 'only a later explicit refresh may perform a new read');
    return snapshot(actorId, 2, 'recovered');
  });
  await hydrateOfficeSession(actor);

  await assert.rejects(refreshOfficeSession(), (error: unknown) => error === failure);
  assert.equal(calls, 2);
  assert.equal(readOfficeSnapshot().world.announcementMessage, 'initial');
  await refreshOfficeSession();
  assert.equal(readOfficeSnapshot().world.announcementMessage, 'recovered');
});

test('failure from an old office session does not consume the new session’s queued refresh', async (t) => {
  const previous = user('previous');
  const current = user('current');
  const staleRead = deferRead();
  const currentRead = deferRead();
  const loads = new Map<string, number>();
  controlReads(t, (actorId) => {
    const load = (loads.get(actorId) ?? 0) + 1;
    loads.set(actorId, load);
    if (load === 1) return Promise.resolve(snapshot(actorId, 1, `initial ${actorId}`));
    if (actorId === previous.id && load === 2) return staleRead.promise;
    if (actorId === current.id && load === 2) return currentRead.promise;
    assert.equal(actorId, current.id, 'stale session must not retry');
    assert.equal(load, 3);
    return Promise.resolve(snapshot(actorId, 3, 'new session latest'));
  });
  await hydrateOfficeSession(previous);
  const staleResult = Promise.allSettled([refreshOfficeSession()]);
  await hydrateOfficeSession(current);
  const first = refreshOfficeSession();
  const queued = refreshOfficeSession();

  staleRead.reject(new Error('old session failed'));
  await staleResult;
  assert.equal(readOfficeSnapshot().sessionUser?.id, current.id);
  currentRead.resolve(snapshot(current.id, 2, 'new session first read'));
  await Promise.all([first, queued]);
  assert.deepEqual(
    [...loads],
    [
      [previous.id, 2],
      [current.id, 3],
    ],
  );
  assert.equal(readOfficeSnapshot().world.announcementMessage, 'new session latest');
});
