import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { bootstrapOffice } from '../app/bootstrap';
import { createLocalOfficePersistence } from '../app/localPersistence';
import { clearOfficeSession, hydrateOfficeSession } from '../app/officeSession';
import { persistenceAdapter, setPersistenceAdapter } from '../app/persistenceAdapter';
import { createOfficeNetwork } from '../app/runtimeNetwork';
import type { SessionUser } from '../kernel/types/identity';
import { setIdentitySession, useIdentityStore } from '../modules/identity';
import { useGiftsStore } from '../modules/social';
import { useWorldStore } from '../world/store/useWorldStore';

test('an idle local campaign owner dispatches a same-day scheduled gift at its due tick', async (t) => {
  const start = Date.UTC(2026, 11, 6, 3);
  const due = start + 60_000;
  const campaignId = 'local-idle-campaign';
  let now = start;
  const employee = (id: string): SessionUser => ({
    id,
    username: id,
    displayName: id,
    accountType: 'employee',
    roles: ['employee'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: start,
  });
  const recipient = { ...employee('campaign-recipient'), username: 'campaign-recipient' };
  const owner: SessionUser = { ...employee('campaign-owner'), roles: ['employee', 'admin'] };
  const adapter = createLocalOfficePersistence({
    storage: null,
    timeZone: 'Asia/Ho_Chi_Minh',
    currentSession: () => useIdentityStore.getState().sessionUser,
    currentActorId: () => useIdentityStore.getState().sessionUser?.id,
    findAssetGiftRecipient: async (username) => (username === recipient.username ? recipient : null),
  });
  let snapshotReads = 0;
  const loadSnapshot = adapter.loadSnapshot.bind(adapter);
  adapter.loadSnapshot = (actorId) => {
    snapshotReads++;
    return loadSnapshot(actorId);
  };
  const originalAdapter = persistenceAdapter;
  const originalDateNow = Date.now;
  const originalPerformanceNow = Object.getOwnPropertyDescriptor(performance, 'now');
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let intervalTick: (() => void) | undefined;
  t.after(() => {
    try {
      useWorldStore.getState().stopWorldSession();
      useIdentityStore.setState({ sessionUser: null, nickname: '' });
      clearOfficeSession();
    } finally {
      setPersistenceAdapter(originalAdapter);
      Date.now = originalDateNow;
      if (originalPerformanceNow) Object.defineProperty(performance, 'now', originalPerformanceNow);
      else Reflect.deleteProperty(performance, 'now');
    }
  });

  Date.now = () => now;
  Object.defineProperty(performance, 'now', { configurable: true, value: () => now - start });
  setPersistenceAdapter(adapter);
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      setInterval(callback: () => void, interval: number) {
        assert.equal(interval, 5_000);
        assert.equal(intervalTick, undefined);
        intervalTick = callback;
        return 1;
      },
    },
  });
  try {
    bootstrapOffice(createOfficeNetwork('local'));
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  }
  const tick = intervalTick;
  assert.ok(tick);
  const runTick = async (at: number) => {
    now = at;
    tick();
    await setImmediate();
  };
  const scheduleStatus = () => useGiftsStore.getState().campaignSchedules.find(({ id }) => id === campaignId)?.status;
  // The owner snapshot itself dispatches due campaigns. Read the recipient profile instead.
  const recipientGifts = async () =>
    (await adapter.loadPlayerProfile(recipient.id)).assetGifts?.filter((gift) => gift.campaignId === campaignId);

  setIdentitySession(owner);
  await hydrateOfficeSession(owner);
  useWorldStore.getState().startWorldSession();
  await runTick(start + 5_000);
  assert.equal(snapshotReads, 2, 'the first tick primes the normal office-day refresh');

  assert.equal(
    await useGiftsStore.getState().manageGiftCampaign({
      action: 'schedule',
      at: due,
      request: {
        campaignId,
        usernames: [recipient.username],
        itemId: 'gift-iced-milk-coffee',
        quantity: 1,
        wrapping: 'celebration',
        message: 'Quà riêng từ lịch',
      },
    }),
    true,
  );
  assert.equal(scheduleStatus(), 'scheduled');
  const readsAfterScheduling = snapshotReads;
  await runTick(due - 5_000);
  assert.equal(snapshotReads, readsAfterScheduling, 'a future campaign does not trigger an early refresh');
  assert.equal(scheduleStatus(), 'scheduled');
  assert.deepEqual(await recipientGifts(), []);

  await runTick(due);
  assert.equal(scheduleStatus(), 'sent', 'the due tick updates the owner without a manual refresh');
  const delivered = await recipientGifts();
  assert.equal(delivered?.length, 1);
  await runTick(due + 5_000);
  await runTick(due + 10_000);
  assert.deepEqual(await recipientGifts(), delivered, 'later ticks do not duplicate the gift');
});
