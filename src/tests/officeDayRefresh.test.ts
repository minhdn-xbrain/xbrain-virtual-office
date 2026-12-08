import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { bootstrapOffice } from '../app/bootstrap';
import { createLocalOfficePersistence } from '../app/localPersistence';
import { clearOfficeSession, hydrateOfficeSession } from '../app/officeSession';
import { persistenceAdapter, setPersistenceAdapter } from '../app/persistenceAdapter';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from '../../shared/world/persistenceDefaults';
import { createOfficeNetwork } from '../app/runtimeNetwork';
import type { OfficeSnapshot } from '../kernel/ports/officeSave';
import type { PersistencePort } from '../kernel/ports/PersistencePort';
import type { SessionUser } from '../kernel/types/identity';
import { useQuestsStore } from '../modules/activities/quests';
import { setIdentitySession, useIdentityStore } from '../modules/identity';
import { useWorldStore } from '../world/store/useWorldStore';

test('the office day refresh retries a failed midnight read, then stops after applying the new day', async (t) => {
  const midnight = Date.UTC(2026, 11, 5, 17);
  const timeZone = 'Asia/Ho_Chi_Minh';
  const expectedCalls: number[] = [];
  let now = midnight - 10_000;
  let tick: (() => void) | undefined;
  let completeRead!: (value: OfficeSnapshot) => void;
  const pendingRead = new Promise<OfficeSnapshot>((resolve) => {
    completeRead = resolve;
  });
  const previousDateNow = Date.now;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const previousAdapter = persistenceAdapter;
  const adapter: PersistencePort = createLocalOfficePersistence({ storage: null });
  const actor: SessionUser = {
    id: 'guest:office-day',
    displayName: 'Office Day QA',
    accountType: 'guest',
    roles: ['guest'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: now,
  };
  const snapshot = (at: number, revision: number): OfficeSnapshot => ({
    profile: createEphemeralGuestProfile(actor.id, at, timeZone),
    world: createDefaultOfficeWorldState(false, at, timeZone),
    revision,
    timeZone,
  });
  adapter.loadSnapshot = async (actorId) => {
    assert.equal(actorId, actor.id);
    expectedCalls.push(Date.now());
    if (expectedCalls.length <= 2) return snapshot(now, expectedCalls.length);
    if (expectedCalls.length === 3) throw new Error('first midnight read unreachable');
    if (expectedCalls.length === 4) return pendingRead;
    return snapshot(now, expectedCalls.length);
  };
  t.after(() => {
    completeRead(snapshot(now, 4));
    try {
      useWorldStore.getState().stopWorldSession();
      useIdentityStore.setState({ sessionUser: null, nickname: '' });
      clearOfficeSession();
    } finally {
      setPersistenceAdapter(previousAdapter);
      Date.now = previousDateNow;
    }
  });

  Date.now = () => now;
  setPersistenceAdapter(adapter);
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      setInterval(callback: () => void, interval: number) {
        assert.equal(interval, 5_000);
        assert.equal(tick, undefined);
        tick = callback;
        return 1;
      },
    },
  });
  try {
    bootstrapOffice(createOfficeNetwork('cloudflare'));
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
  const intervalTick = tick;
  assert.ok(intervalTick);
  const runTick = async (at: number) => {
    now = at;
    intervalTick();
    await setImmediate();
  };

  setIdentitySession(actor);
  await hydrateOfficeSession(actor);
  useWorldStore.getState().startWorldSession();
  await runTick(midnight - 5_000);
  assert.deepEqual(expectedCalls, [midnight - 10_000, midnight - 5_000]);
  assert.equal(useQuestsStore.getState().questsDateKey, '2026-12-05');

  await runTick(midnight);
  assert.equal(expectedCalls.length, 3, 'first tick on the office’s new day requests a snapshot');
  assert.equal(useQuestsStore.getState().questsDateKey, '2026-12-05');

  await runTick(midnight + 5_000);
  assert.equal(expectedCalls.length, 4, 'the next tick retries the failed office-day refresh');
  assert.equal(useQuestsStore.getState().questsDateKey, '2026-12-05');

  await runTick(midnight + 10_000);
  assert.equal(expectedCalls.length, 4, 'a pending same-day retry must not schedule another read');
  completeRead(snapshot(now, 4));
  await setImmediate();
  assert.equal(useQuestsStore.getState().questsDateKey, '2026-12-06');
  await runTick(midnight + 15_000);
  assert.equal(expectedCalls.length, 4, 'a healthy office day must not refresh on every tick');
});
