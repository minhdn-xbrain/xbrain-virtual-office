import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createLocalOfficePersistence } from '../app/localPersistence';
import { CloudflarePersistenceAdapter } from '../infrastructure/cloudflare/persistence/CloudflarePersistenceAdapter';
import {
  clearOfficeSession,
  getManualCloudflareSnapshotRefresh,
  hydrateOfficeSession,
  readOfficeSnapshot,
  refreshOfficeSession,
} from '../app/officeSession';
import { persistenceAdapter, setPersistenceAdapter } from '../app/persistenceAdapter';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from '../../shared/world/persistenceDefaults';
import type { OfficeSnapshot } from '../kernel/ports/officeSave';
import type { PersistencePort } from '../kernel/ports/PersistencePort';
import type { SessionUser } from '../kernel/types/identity';
import { ASSET_GIFT_LIFETIME_MS } from '../kernel/types/assetGift';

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

function snapshot(actorId: string, revision: number, announcementMessage: string) {
  const at = initialTime + revision;
  return {
    profile: createEphemeralGuestProfile(actorId, at),
    world: { ...createDefaultOfficeWorldState(false, at), announcementMessage },
    revision,
    serverTimestamp: at,
    timeZone: 'Asia/Ho_Chi_Minh',
  };
}

function deferRead() {
  let resolve!: (value: ReturnType<typeof snapshot>) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<ReturnType<typeof snapshot>>((onResolve, onReject) => {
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

test('manual browse refresh is absent in warmed local mode even when a GET-like snapshot would reclaim an expired gift', async (t) => {
  const previous = persistenceAdapter;
  let now = initialTime;
  const employee = (name: string): SessionUser => ({
    ...user(name),
    id: `employee:${name}`,
    username: name,
    accountType: 'employee',
    roles: ['employee'],
  });
  const actor = employee('owned');
  const peer = employee('peer');
  const store = new Map<string, string>();
  const local = createLocalOfficePersistence({
    storage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => void store.set(key, value),
      removeItem: (key) => void store.delete(key),
    },
    currentSession: () => actor,
    currentActorId: () => actor.id,
    findAssetGiftRecipientById: async (id) => (id === peer.id ? peer : null),
    clock: { now: () => now },
  });
  setPersistenceAdapter(local);
  t.after(() => {
    clearOfficeSession();
    setPersistenceAdapter(previous);
  });

  await hydrateOfficeSession(actor);
  const sent = await local.submitCommand(
    {
      playerId: actor.id,
      clientTimestamp: now,
      idempotencyKey: 'manual-snapshot-scope:gift',
      type: 'SEND_ASSET_GIFT',
      payload: {
        recipientId: peer.id,
        source: 'inventory',
        lines: [{ itemId: 'gift-iced-milk-coffee', quantity: 1 }],
        wrapping: 'classic',
        message: 'Disposable regression fixture',
      },
    },
    actor.id,
  );
  assert.equal(sent.ok, true, sent.errorVi);
  const giftId = sent.profile.assetGifts?.[0]?.id;
  assert.ok(giftId);
  now += ASSET_GIFT_LIFETIME_MS;
  const storedBefore = new Map(store);
  // Both Inventory and Leaderboard receive their handler only from this exact App boundary.
  assert.equal(getManualCloudflareSnapshotRefresh(actor.id), undefined);
  assert.deepEqual(store, storedBefore, 'manual browse capability check cannot settle gifts or write local state');
  const positiveControl = await local.loadSnapshot(actor.id);
  assert.equal(positiveControl.profile.assetGifts?.find((gift) => gift.id === giftId)?.status, 'expired');
  assert.notDeepEqual(
    store,
    storedBefore,
    'fixture establishes that an unguarded local snapshot really does settle it',
  );
});

test('manual Cloudflare snapshot callback requires warmed exact actor and expires on session or adapter replacement', async (t) => {
  const previous = persistenceAdapter;
  const actor = user('cloud');
  const pending = deferRead();
  const adapter = new CloudflarePersistenceAdapter();
  const calls: string[] = [];
  adapter.loadSnapshot = async (actorId) => {
    calls.push(actorId);
    return calls.length === 2 ? pending.promise : snapshot(actorId, calls.length, 'cloud projection');
  };
  setPersistenceAdapter(adapter);
  t.after(() => {
    clearOfficeSession();
    setPersistenceAdapter(previous);
  });

  assert.equal(getManualCloudflareSnapshotRefresh(actor.id), undefined);
  await hydrateOfficeSession(actor);
  assert.equal(getManualCloudflareSnapshotRefresh('other'), undefined);
  const refresh = getManualCloudflareSnapshotRefresh(actor.id);
  assert.ok(refresh);
  const inFlight = refresh();
  const queued = refresh();
  const errors = [
    assert.rejects(inFlight, /session changed during refresh/),
    assert.rejects(queued, /session changed during refresh/),
  ];
  const local = createLocalOfficePersistence({ storage: null });
  let localReads = 0;
  local.loadSnapshot = async () => {
    localReads++;
    throw new Error('Local snapshot must not run.');
  };
  setPersistenceAdapter(local);
  pending.resolve(snapshot(actor.id, 99, 'stale adapter'));
  await Promise.all(errors);
  assert.equal(localReads, 0, 'a coalesced follow-up may not fall through to local maintenance');
  assert.equal(getManualCloudflareSnapshotRefresh(actor.id), undefined);
  assert.throws(refresh, /no longer active/);
  assert.equal(readOfficeSnapshot().world.announcementMessage, 'cloud projection');

  setPersistenceAdapter(adapter);
  await hydrateOfficeSession(actor);
  assert.throws(refresh, /no longer active/, 'even the same SessionUser object needs a fresh capability after relogin');
  const next = getManualCloudflareSnapshotRefresh(actor.id);
  assert.ok(next);
  await next();
  assert.deepEqual(calls, [actor.id, actor.id, actor.id, actor.id]);
  clearOfficeSession();
  assert.throws(next, /no longer active/);
});
