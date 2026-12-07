import { useOfficeOverlayStore } from '../../ui/overlay/useOfficeOverlayStore';
import { useCommerceStore } from '../../modules/commerce';
import { useCustomizationStore, createEmptyDeskSlots } from '../../modules/customization';
import { useGiftsStore } from '../../modules/social';
import { useInventoryStore } from '../../modules/inventory';
import { useMinigamesStore } from '../../modules/activities/minigames';
import {
  useOfficeAdminStore,
  canAccessChatChannel,
  canPerformWorldAction,
  getEffectivePermissions,
  getPermissionDeniedReason,
  hasPermission,
  useIdentityStore,
} from '../../modules/identity';
import { useQuestsStore } from '../../modules/activities/quests';
import { useWalletStore } from '../../modules/economy';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { SCHEMA_VERSION } from '../../kernel/ports/officeSave';
import { LocalAuthAdapter } from '../../infrastructure/persistence/LocalAuthAdapter';
import { setAuthAdapter } from '../../app/authAdapter';
import type { SessionUser } from '../../kernel/types/identity';

import { OFFICE_MAP_DATA } from '../../world/map/officeMapData';

import { evaluateInteractionTarget } from '../../world/engine/interaction/interactionResolver';
import type { InteractionTarget, InteractionWorldSnapshot } from '../../world/engine/interaction/interactionTypes';
import { createLocalOfficeNetwork } from '../../app/localNetwork';
import { createLocalOfficePersistence } from '../../app/localPersistence';
import { bootstrapOffice } from '../../app/bootstrap';
import { hydrateOfficeSession, projectOfficeSnapshot, readOfficeSnapshot } from '../../app/officeSession';
import { setPersistenceAdapter, persistenceAdapter } from '../../app/persistenceAdapter';
import { logout } from '../../app/sessionLifecycle';
import {
  saveConfirmedSessionAppearance,
  connectIdentityNetwork,
  setIdentitySession,
} from '../../modules/identity/store/useIdentityStore';

import { useWorldStore } from '../../world/store/useWorldStore';
import { networkAdapter } from '../../world/store/worldBindings';
import { OverlayManager } from '../../ui/overlay/OverlayManager';
import type { EconomyCommandEnvelope } from '../../kernel/ports/officeSave';

bootstrapOffice();

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  has(key: string): boolean {
    return this.values.has(key);
  }
}

function makeUser(id: string, accountType: 'guest' | 'employee', roles: SessionUser['roles']): SessionUser {
  return {
    id,
    username: accountType === 'employee' ? id : undefined,
    displayName: id,
    accountType,
    roles,
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 1_735_689_600_000,
  };
}

const guestUser = makeUser('guest:test-visitor', 'guest', ['guest']);
const employeeUser = makeUser('employee-a', 'employee', ['employee']);
const adminUser = makeUser('employee-admin', 'employee', ['employee', 'admin']);

test('auth domain modules remain pure and browser/framework independent', async () => {
  const sourceFiles = [
    new URL('../../kernel/types/identity.ts', import.meta.url),
    new URL('../../modules/identity/domain/permissionPolicy.ts', import.meta.url),
  ];
  for (const file of sourceFiles) {
    const source = await readFile(file, 'utf8');
    assert.doesNotMatch(source, /from\s+['"](?:react|three|@react-three\/[^'"]*)['"]/i);
    assert.doesNotMatch(source, /\b(?:window|localStorage|sessionStorage)\b/);
  }
});

test('RBAC matrix separates Guest, Employee, Admin, and desk ownership', () => {
  assert.equal(hasPermission(guestUser, 'world.move'), true);
  assert.equal(hasPermission(guestUser, 'world.sit'), true);
  assert.equal(hasPermission(guestUser, 'world.interact.basic'), true);
  assert.equal(hasPermission(guestUser, 'chat.public'), true);
  assert.equal(hasPermission(guestUser, 'chat.meeting'), false);
  assert.equal(hasPermission(guestUser, 'minigame.play'), true);
  assert.equal(hasPermission(guestUser, 'shop.purchase'), false);
  assert.equal(hasPermission(guestUser, 'desk.claim'), false);
  assert.equal(hasPermission(guestUser, 'quest.claim'), false);
  assert.equal(hasPermission(guestUser, 'admin.console.access'), false);
  assert.equal(canAccessChatChannel(guestUser, 'proximity'), true);
  assert.equal(canAccessChatChannel(guestUser, 'meeting:A03'), false);

  assert.equal(hasPermission(employeeUser, 'chat.meeting'), true);
  assert.equal(hasPermission(employeeUser, 'economy.earn'), true);
  assert.equal(hasPermission(employeeUser, 'shop.purchase'), true);
  assert.equal(hasPermission(employeeUser, 'inventory.manage'), true);
  assert.equal(hasPermission(employeeUser, 'desk.claim'), true);
  assert.equal(hasPermission(employeeUser, 'desk.edit.own'), true);
  assert.equal(hasPermission(employeeUser, 'pet.manage'), true);
  assert.equal(hasPermission(employeeUser, 'gift.send'), true);
  assert.equal(hasPermission(employeeUser, 'quest.claim'), true);
  assert.equal(hasPermission(employeeUser, 'admin.console.access'), false);

  const adminPermissions = getEffectivePermissions(adminUser);
  assert.equal(adminPermissions.has('shop.purchase'), true);
  assert.equal(adminPermissions.has('admin.console.access'), true);
  assert.equal(adminPermissions.has('admin.office.configure'), true);
  assert.equal(adminPermissions.has('admin.announcement.broadcast'), true);
  assert.equal(adminPermissions.has('admin.event.trigger'), true);
  assert.equal(adminPermissions.has('admin.roles.view'), true);

  assert.equal(
    canPerformWorldAction(employeeUser, 'OpenDeskEditor', { resourceType: 'desk', ownerId: employeeUser.id }),
    true,
  );
  assert.equal(canPerformWorldAction(employeeUser, 'OpenDeskEditor', { resourceType: 'desk', ownerId: null }), true);
  assert.equal(
    canPerformWorldAction(adminUser, 'OpenDeskEditor', { resourceType: 'desk', ownerId: 'employee-b' }),
    false,
    'Admin privilege must not confer ownership of another employee desk',
  );
  assert.equal(
    canPerformWorldAction(adminUser, 'OpenDeskEditor', { resourceType: 'desk', ownerId: adminUser.id }),
    true,
  );
  assert.equal(canPerformWorldAction(guestUser, 'OpenDeskEditor', { resourceType: 'desk', ownerId: null }), false);
  assert.match(getPermissionDeniedReason('chat.meeting'), /Nhân viên/);
});

test('Interaction allows Guest desk inspection but blocks editing, hidden-object claims, and Admin ownership bypass', () => {
  const target: InteractionTarget = {
    id: 'desk-p1-n-0',
    type: 'desk',
    labelVi: 'Bàn làm việc A02',
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    interactRadius: 3,
    clickPolicy: 'immediate',
    metadata: { isClaimableDesk: true },
  };
  const baseSnapshot: InteractionWorldSnapshot = {
    playerId: guestUser.id,
    sessionUser: guestUser,
    playerX: 0,
    playerZ: 0,
    sittingChairId: null,
    heldItem: null,
    inputLocked: false,
    lightingMode: 'day',
    occupiedChairIds: new Set<string>(),
    snapSlots: OFFICE_MAP_DATA.snapSlots,
    snapSlotStates: {},
    deskLayouts: {},
    claimedDeskId: null,
    collectedHiddenObjectIds: new Set<string>(),
  };
  const guestDesk = evaluateInteractionTarget(target, baseSnapshot);
  assert.equal(guestDesk?.actionId, 'InspectDesk');
  assert.equal(guestDesk?.available, true);

  const employeeDesk = evaluateInteractionTarget(target, {
    ...baseSnapshot,
    playerId: employeeUser.id,
    sessionUser: employeeUser,
  });
  assert.equal(employeeDesk?.actionId, 'OpenDeskEditor');
  assert.equal(employeeDesk?.available, true);

  const otherOwnerLayout = {
    deskId: target.id,
    ownerId: 'employee-b',
    ownerName: 'Nhân viên B',
    version: 1,
    slots: createEmptyDeskSlots(),
    updatedAt: 1,
  };
  const adminOnOtherDesk = evaluateInteractionTarget(target, {
    ...baseSnapshot,
    playerId: adminUser.id,
    sessionUser: adminUser,
    deskLayouts: { [target.id]: otherOwnerLayout },
  });
  assert.equal(adminOnOtherDesk?.actionId, 'InspectDesk');
  assert.equal(adminOnOtherDesk?.available, true);

  const hiddenObject: InteractionTarget = {
    id: 'hidden-test',
    type: 'hidden-object',
    labelVi: 'Vật phẩm ẩn',
    worldX: 0,
    worldY: 0,
    worldZ: 0,
    interactRadius: 2,
    clickPolicy: 'immediate',
    metadata: { rewardOc: 10 },
  };
  const guestHidden = evaluateInteractionTarget(hiddenObject, baseSnapshot);
  assert.equal(guestHidden?.available, false);
  assert.match(guestHidden?.unavailableReasonVi ?? '', /Nhân viên/);
});

test('LocalAuthAdapter scopes session-only Employee sign-in and rejects expired or legacy records', async () => {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const auth = new LocalAuthAdapter({ localStorage, sessionStorage });
  const key = 'xbrain_office.employee-session';
  const beforeLogin = Date.now();
  assert.equal((await auth.authenticateEmployee('minh', 'minh123')).ok, true);
  const remembered = localStorage.getItem(key);
  assert.ok(remembered);
  const record = JSON.parse(remembered);
  assert.ok(record.expiresAt >= beforeLogin + 604_800_000 && record.expiresAt <= Date.now() + 604_800_000);
  assert.equal(
    (await new LocalAuthAdapter({ localStorage, sessionStorage: new MemoryStorage() }).getCurrentSession())?.id,
    'employee-minh',
  );
  localStorage.setItem(key, JSON.stringify({ schemaVersion: SCHEMA_VERSION, user: record.user }));
  assert.equal(await auth.getCurrentSession(), null);

  assert.equal((await auth.authenticateEmployee('minh', 'minh123', undefined, undefined, false)).ok, true);
  assert.equal(localStorage.getItem(key), null);
  const temporary = sessionStorage.getItem(key);
  assert.ok(temporary);
  assert.equal((await new LocalAuthAdapter({ localStorage, sessionStorage }).getCurrentSession())?.id, 'employee-minh');
  assert.equal(
    await new LocalAuthAdapter({ localStorage, sessionStorage: new MemoryStorage() }).getCurrentSession(),
    null,
  );
  sessionStorage.setItem(key, JSON.stringify({ ...JSON.parse(temporary), expiresAt: Date.now() }));
  assert.equal(await auth.getCurrentSession(), null);
  await auth.logout();
  assert.equal(sessionStorage.getItem(key), null);
});

test('LocalAuthAdapter keeps session-only appearance isolated and restores only confirmed auth cosmetics', async () => {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const auth = new LocalAuthAdapter({ localStorage, sessionStorage });
  await assert.rejects(() => auth.saveSessionAppearance({ hasGlasses: true }), /Active session required/);
  await auth.createGuestSession('QA Guest', 'minh', 'sky');
  assert.deepEqual(await auth.saveSessionAppearance({ avatarPresetId: 'linh', clothingColorId: 'coral' }), {
    avatarPresetId: 'linh',
    clothingColorId: 'coral',
    hasGlasses: false,
    hasHeadphones: false,
  });
  await auth.saveSessionAppearance({ hasHeadphones: true, hasGlasses: true });
  const restored = new LocalAuthAdapter({ localStorage, sessionStorage });
  const guest = await restored.getCurrentSession();
  assert.equal(guest?.avatarPresetId, 'linh');
  assert.equal(guest?.clothingColorId, 'coral');
  assert.equal(guest?.hasGlasses, true);
  assert.equal(guest?.hasHeadphones, true);
  await assert.rejects(() => auth.saveSessionAppearance({ clothingColorId: 'emerald' }), /Invalid session appearance/);
  assert.deepEqual(await auth.getCurrentSession(), guest);
  await auth.logout();
  assert.equal(await restored.getCurrentSession(), null);
  await auth.authenticateEmployee('minh', 'minh123', undefined, undefined, false);
  await auth.saveSessionAppearance({ hasHeadphones: true });
  assert.equal(
    await new LocalAuthAdapter({ localStorage, sessionStorage: new MemoryStorage() }).getCurrentSession(),
    null,
  );
  assert.equal((await restored.getCurrentSession())?.hasHeadphones, true);
  await auth.authenticateEmployee('minh', 'minh123');
  assert.equal((await auth.getCurrentSession())?.hasHeadphones, undefined, 'new sign-in restores defaults');
});

function deferAppearance<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('Profile save lane survives close/reopen, keeps deferred acks ordered and never crosses a restored login', async () => {
  const before = useIdentityStore.getState();
  const announced: unknown[] = [];
  connectIdentityNetwork({
    updateLocalProfile: (appearance) => {
      announced.push(appearance);
    },
  });
  try {
    const first = { ...makeUser('guest:first', 'guest', ['guest']), avatarPresetId: 'minh', clothingColorId: 'sky' };
    const firstAck = { avatarPresetId: 'huy', clothingColorId: 'slate', hasGlasses: false, hasHeadphones: false };
    const secondAck = { ...firstAck, hasHeadphones: true };
    const firstDeferred = deferAppearance<typeof firstAck>();
    const secondDeferred = deferAppearance<typeof secondAck>();
    const calls: string[] = [];
    setIdentitySession(first);
    assert.equal(useIdentityStore.getState().hasGlasses, true);
    const saveFirst = saveConfirmedSessionAppearance({ avatarPresetId: 'huy' }, async () => {
      calls.push('first');
      return firstDeferred.promise;
    });

    // Two consumers share the same lane even when the first Profile instance is closed.
    useOfficeOverlayStore.getState().setProfilePopoverOpen(false);
    useOfficeOverlayStore.getState().setProfilePopoverOpen(true);
    assert.equal(useIdentityStore.getState().appearanceSaveStatus, 'saving');
    const saveSecond = saveConfirmedSessionAppearance({ hasHeadphones: true }, async () => {
      calls.push('second');
      assert.equal(useIdentityStore.getState().avatarPresetId, 'huy');
      return secondDeferred.promise;
    });
    await Promise.resolve();
    assert.deepEqual(calls, ['first']);
    assert.deepEqual(announced, []);
    firstDeferred.resolve(firstAck);
    await saveFirst;
    assert.deepEqual(announced, [firstAck]);
    assert.equal(useIdentityStore.getState().appearanceSaveStatus, 'saving');
    secondDeferred.resolve(secondAck);
    await saveSecond;
    assert.deepEqual(calls, ['first', 'second']);
    assert.deepEqual(announced, [firstAck, secondAck]);
    assert.equal(useIdentityStore.getState().appearanceSaveStatus, 'idle');
    assert.equal(useIdentityStore.getState().hasHeadphones, true);

    await saveConfirmedSessionAppearance({ hasGlasses: true }, async () => {
      throw new Error('no ack');
    });
    assert.equal(useIdentityStore.getState().appearanceSaveStatus, 'unconfirmed');
    assert.equal(useIdentityStore.getState().hasGlasses, false);
    assert.deepEqual(announced, [firstAck, secondAck]);

    const stale = deferAppearance<typeof firstAck>();
    const oldActive = saveConfirmedSessionAppearance({ hasGlasses: true }, () => stale.promise);
    const oldQueued = saveConfirmedSessionAppearance({ hasHeadphones: false }, async () => {
      calls.push('stale-queued');
      return firstAck;
    });
    await Promise.resolve();
    // The same account/Guest ID can have a distinct login/restore epoch.
    setIdentitySession(first);
    stale.resolve(firstAck);
    await Promise.all([oldActive, oldQueued]);
    assert.equal(useIdentityStore.getState().avatarPresetId, 'minh');
    assert.equal(useIdentityStore.getState().hasHeadphones, false);
    assert.equal(useIdentityStore.getState().appearanceSaveStatus, 'idle');
    assert.deepEqual(calls, ['first', 'second']);
    assert.deepEqual(announced, [firstAck, secondAck]);
  } finally {
    useOfficeOverlayStore.getState().setProfilePopoverOpen(false);
    connectIdentityNetwork(networkAdapter);
    useIdentityStore.setState(before);
  }
});

test('LocalAuthAdapter keeps Guest sessions in sessionStorage and Employee sessions in localStorage', async () => {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const auth = new LocalAuthAdapter({ localStorage, sessionStorage });

  const guestResult = await auth.createGuestSession('Khách thử nghiệm', 'minh', 'sky');
  assert.equal(guestResult.ok, true);
  if (!guestResult.ok) return;
  assert.match(guestResult.user.id, /^guest:/);
  assert.equal(localStorage.getItem('xbrain_office.employee-session'), null);
  const savedGuest = sessionStorage.getItem('xbrain_office.guest-session');
  assert.ok(savedGuest);
  assert.equal(JSON.parse(savedGuest).schemaVersion, SCHEMA_VERSION);
  assert.equal((await auth.getCurrentSession())?.id, guestResult.user.id);

  const employeeResult = await auth.authenticateEmployee('minh', 'minh123', 'linh', 'sand');
  assert.equal(employeeResult.ok, true);
  if (!employeeResult.ok) return;
  assert.equal(employeeResult.user.id, 'employee-minh');
  assert.equal(employeeResult.user.accountType, 'employee');
  assert.deepEqual(employeeResult.user.roles, ['employee']);
  assert.equal(sessionStorage.getItem('xbrain_office.guest-session'), null);
  const savedEmployee = localStorage.getItem('xbrain_office.employee-session');
  assert.ok(savedEmployee);
  assert.equal(JSON.parse(savedEmployee).schemaVersion, SCHEMA_VERSION);
  assert.equal((await auth.getCurrentSession())?.id, 'employee-minh');

  const adminResult = await auth.authenticateEmployee('admin', 'admin123', 'huy', 'slate');
  assert.equal(adminResult.ok, true);
  if (adminResult.ok) assert.deepEqual(adminResult.user.roles, ['employee', 'admin']);
  const directory = await auth.listEmployees();
  assert.equal(directory.length, 3);
  assert.equal('password' in directory[0], false);

  await auth.logout();
  assert.equal(localStorage.getItem('xbrain_office.employee-session'), null);
  assert.equal(sessionStorage.getItem('xbrain_office.guest-session'), null);
  assert.equal(await auth.getCurrentSession(), null);
});

test('LocalAuthAdapter restores a session under the new brand and signs out both keys', async () => {
  const localStorage = new MemoryStorage();
  const auth = new LocalAuthAdapter({ localStorage, sessionStorage: new MemoryStorage() });
  const previousKey = 'xbrain.identity.employee-session';
  const key = 'xbrain_office.employee-session';
  const employee = await auth.authenticateEmployee('minh', 'minh123', 'linh', 'sand');
  assert.ok(employee.ok);
  const entry = localStorage.getItem(key);
  assert.ok(entry);
  localStorage.removeItem(key);
  localStorage.setItem(previousKey, entry);

  assert.deepEqual(await auth.getCurrentSession(), employee.user);
  assert.equal(localStorage.getItem(key), entry);
  assert.equal(localStorage.getItem(previousKey), null);

  localStorage.setItem(previousKey, entry);
  await auth.logout();
  assert.equal(localStorage.getItem(key), null);
  assert.equal(localStorage.getItem(previousKey), null);
  assert.equal(await auth.getCurrentSession(), null);
});

test('LocalAuthAdapter falls back to a signed-out session for invalid stored records', async () => {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const auth = new LocalAuthAdapter({ localStorage, sessionStorage });
  const employee = await auth.authenticateEmployee('minh', 'minh123', 'linh', 'sand');
  assert.ok(employee.ok);

  localStorage.setItem(
    'xbrain_office.employee-session',
    JSON.stringify({
      schemaVersion: SCHEMA_VERSION + 1,
      user: employee.user,
    }),
  );
  sessionStorage.setItem('xbrain_office.guest-session', '{corrupted');
  assert.equal(await auth.getCurrentSession(), null);

  localStorage.setItem(
    'xbrain_office.employee-session',
    JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      user: { id: employee.user.id, accountType: 'employee' },
    }),
  );
  assert.equal(await auth.getCurrentSession(), null);
});

test('Local multiplayer binds the local player id dynamically on connect and reconnect', async () => {
  const adapter = createLocalOfficeNetwork({ supportsDemoNPCs: false });
  const basePayload = {
    nickname: 'Nhân viên thử',
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    spawnX: OFFICE_MAP_DATA.spawnPoint.x,
    spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
    spawnYaw: OFFICE_MAP_DATA.spawnPoint.rotationY,
  };
  await adapter.connect({ ...basePayload, playerId: employeeUser.id });
  assert.equal(adapter.localPlayerId, employeeUser.id);
  assert.equal(adapter.getRemotePlayers().length, 0);
  adapter.disconnect();
  await adapter.connect({ ...basePayload, playerId: guestUser.id });
  assert.equal(adapter.localPlayerId, guestUser.id);
  adapter.disconnect();
});

test('Local persistence isolates employee profiles and shares desk ownership, announcements, and audit logs', async () => {
  const storage = new MemoryStorage();
  const adapterA = createLocalOfficePersistence({ storage, supportsDemoNPCs: false });
  const profileA = await adapterA.loadPlayerProfile('employee-a');
  assert.equal(profileA.walletBalance, 500);

  const purchase: EconomyCommandEnvelope<'PURCHASE_ITEM', { itemId: string }> = {
    idempotencyKey: 'test-buy-employee-a',
    playerId: 'employee-a',
    clientTimestamp: Date.now(),
    type: 'PURCHASE_ITEM',
    payload: { itemId: 'decor-cactus-pink' },
  };
  const purchased = await adapterA.submitCommand(purchase);
  assert.equal(purchased.ok, true);
  assert.equal(purchased.profile.walletBalance, 415);

  const profileB = await adapterA.loadPlayerProfile('employee-b');
  assert.equal(profileB.walletBalance, 500);
  assert.equal(profileB.inventory.find((item) => item.itemId === 'decor-cactus-mini')?.quantity, 1);
  const reloadedProfileA = await adapterA.loadPlayerProfile('employee-a');
  assert.equal(reloadedProfileA.walletBalance, 415);
  assert.equal(reloadedProfileA.inventory.find((item) => item.itemId === 'decor-cactus-pink')?.quantity, 1);

  const guestId = 'guest:ephemeral-isolation-check';
  const guestProfile = await adapterA.loadPlayerProfile(guestId);
  assert.equal(guestProfile.walletBalance, 0);
  assert.equal(guestProfile.inventory.length, 0);
  assert.equal(storage.has(`xbrain_office.profile.${guestId}`), false);

  const desk = OFFICE_MAP_DATA.desks.find(
    (candidate) => candidate.zoneId === 'A02' && !candidate.isExecutive && !candidate.isReception,
  );
  assert.ok(desk, 'A claimable A02 desk must exist');
  const claim: EconomyCommandEnvelope<'CLAIM_DESK', { deskId: string; playerName: string }> = {
    idempotencyKey: 'test-claim-employee-a',
    playerId: 'employee-a',
    clientTimestamp: Date.now(),
    type: 'CLAIM_DESK',
    payload: { deskId: desk.id, playerName: 'Nhân viên A' },
  };
  const claimed = await adapterA.submitCommand(claim);
  assert.equal(claimed.ok, true);
  assert.equal(claimed.world.deskOwners[desk.id]?.ownerId, 'employee-a');

  const adminWorld = await adapterA.loadOfficeWorldState();
  const now = Date.now();
  await adapterA.saveOfficeWorldState({
    ...adminWorld,
    announcementMessage: 'Thông báo dùng chung từ Admin',
    auditLogs: [
      ...adminWorld.auditLogs,
      {
        id: 'audit-test-admin',
        timestamp: now,
        actorId: 'employee-admin',
        action: 'admin.announcement.broadcast',
        detail: 'Thông báo dùng chung từ Admin',
      },
    ],
  });

  const adapterB = createLocalOfficePersistence({ storage, supportsDemoNPCs: false });
  const sharedWorldForEmployeeB = await adapterB.loadOfficeWorldState();
  const sharedWorldForGuest = await adapterB.loadOfficeWorldState();
  assert.equal(sharedWorldForEmployeeB.announcementMessage, 'Thông báo dùng chung từ Admin');
  assert.equal(sharedWorldForEmployeeB.deskOwners[desk.id]?.ownerName, 'Nhân viên A');
  assert.equal(sharedWorldForGuest.deskOwners[desk.id]?.ownerId, 'employee-a');
  assert.ok(sharedWorldForGuest.auditLogs.some((entry) => entry.action === 'desk.claim'));
  assert.ok(sharedWorldForGuest.auditLogs.some((entry) => entry.action === 'admin.announcement.broadcast'));
});

test('Economy store rejects Guest mutations, skips OC payout for practice, and audits Admin actions', async () => {
  const storage = new MemoryStorage();
  const adapter = createLocalOfficePersistence({ storage, supportsDemoNPCs: false });
  const originalAdapter = persistenceAdapter;
  setPersistenceAdapter(adapter);

  await hydrateOfficeSession(guestUser);
  const deniedPurchase = await useCommerceStore.getState().purchaseItem('decor-cactus-pink');
  assert.equal(deniedPurchase.ok, false);
  assert.match(deniedPurchase.errorVi ?? '', /Nhân viên/);

  assert.equal((await useCustomizationStore.getState().claimDesk('desk-p1-n-0', guestUser.displayName)).ok, false);
  assert.equal(
    (await useCustomizationStore.getState().saveDeskLayout('desk-p1-n-0', createEmptyDeskSlots())).ok,
    false,
  );
  assert.equal((await useInventoryStore.getState().equipPet(null)).ok, false);
  assert.equal((await useQuestsStore.getState().collectHiddenObject('hidden-guest-test')).ok, false);
  assert.equal((await useQuestsStore.getState().claimQuest('quest_morning_start')).ok, false);
  assert.equal((await useQuestsStore.getState().claimCommunityGoal()).ok, false);
  const deniedGift = await useGiftsStore
    .getState()
    .sendGiftToColleague('gift-iced-milk-coffee', guestUser.displayName, 'employee-b', 'Nhân viên B');
  assert.equal(deniedGift.result.ok, false);

  const practice = useMinigamesStore.getState().openGame('snake', 'guest-practice');
  assert.equal(practice.ranked, false);
  assert.equal((await practice.start()).gameId, 'snake');
  assert.equal(useWalletStore.getState().walletBalance, 0);

  await hydrateOfficeSession(employeeUser);
  const deniedUnownedDeskEdit = await useCustomizationStore
    .getState()
    .saveDeskLayout('desk-p1-n-0', createEmptyDeskSlots());
  assert.equal(deniedUnownedDeskEdit.ok, false);
  assert.match(deniedUnownedDeskEdit.errorVi ?? '', /sở hữu của mình/);
  const deniedAdminAction = await useOfficeAdminStore.getState().setSeasonalEvent('normal');
  assert.equal(deniedAdminAction.ok, false);
  assert.match(deniedAdminAction.errorVi ?? '', /không có quyền/i);

  await hydrateOfficeSession(adminUser);
  const adminWorld = readOfficeSnapshot().world;
  projectOfficeSnapshot(readOfficeSnapshot().profile, {
    ...adminWorld,
    deskLayouts: {
      'desk-p1-n-0': {
        deskId: 'desk-p1-n-0',
        ownerId: 'employee-b',
        ownerName: 'Nhân viên B',
        version: 1,
        slots: createEmptyDeskSlots(),
        updatedAt: Date.now(),
      },
    },
  });
  const deniedAdminDeskEdit = await useCustomizationStore
    .getState()
    .saveDeskLayout('desk-p1-n-0', createEmptyDeskSlots());
  assert.equal(deniedAdminDeskEdit.ok, false);
  assert.match(deniedAdminDeskEdit.errorVi ?? '', /sở hữu của mình/);
  assert.equal(await useOfficeAdminStore.getState().updateOfficeConfiguration(false), true);
  assert.equal(await useOfficeAdminStore.getState().broadcastAnnouncement('Thông báo kiểm thử Admin'), true);
  const eventResult = await useOfficeAdminStore.getState().setSeasonalEvent('normal');
  assert.equal(eventResult.ok, true);
  const logs = readOfficeSnapshot().world.auditLogs;
  assert.ok(logs.some((entry) => entry.action === 'admin.office.configure'));
  assert.ok(logs.some((entry) => entry.action === 'admin.announcement.broadcast'));
  assert.ok(logs.some((entry) => entry.action === 'admin.event.trigger'));
  setPersistenceAdapter(originalAdapter);
});

test('Game store logout releases runtime/session state and returns to WelcomeScreen', async () => {
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const auth = new LocalAuthAdapter({ localStorage, sessionStorage });
  const login = await auth.authenticateEmployee('minh', 'minh123', 'minh', 'sky');
  assert.equal(login.ok, true);
  if (!login.ok) return;
  setAuthAdapter(auth);
  useIdentityStore.setState({ sessionUser: login.user, nickname: login.user.displayName });
  useWorldStore.setState({
    screen: 'playing',
    sittingChairId: 'chair-p1-n-0',
  });
  useOfficeOverlayStore.setState({ activeModal: 'adminConsole' });
  await networkAdapter.connect({
    playerId: login.user.id,
    nickname: login.user.displayName,
    avatarPresetId: login.user.avatarPresetId,
    clothingColorId: login.user.clothingColorId,
    spawnX: OFFICE_MAP_DATA.spawnPoint.x,
    spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
    spawnYaw: OFFICE_MAP_DATA.spawnPoint.rotationY,
  });
  assert.equal(networkAdapter.localPlayerId, login.user.id);

  await logout();
  assert.equal(useWorldStore.getState().screen, 'title');
  assert.equal(useIdentityStore.getState().sessionUser, null);
  assert.equal(useWorldStore.getState().sittingChairId, null);
  assert.equal(useOfficeOverlayStore.getState().activeModal, null);
  assert.equal(networkAdapter.localPlayerId, 'unbound-local-player');
  assert.equal(await auth.getCurrentSession(), null);
  assert.equal(readOfficeSnapshot().sessionUser, null);
  setAuthAdapter(new LocalAuthAdapter());
});

test('OverlayManager dismisses Admin Console one layer at a time and preserves lower layers', () => {
  const manager = new OverlayManager();
  manager.open({
    id: 'modal:adminConsole',
    kind: 'modal',
    dismissPolicy: 'escape-and-backdrop',
    onClose: () => undefined,
  });
  manager.open({
    id: 'chat',
    kind: 'chat',
    dismissPolicy: 'escape',
    blocksWorldInput: true,
    onClose: () => undefined,
  });
  assert.equal(manager.closeTopmostByEscape(), 'chat');
  assert.equal(manager.isOpen('modal:adminConsole'), true);
  assert.equal(manager.closeTopmostByEscape(), 'modal:adminConsole');
  assert.equal(manager.hasActiveModal(), false);
});
