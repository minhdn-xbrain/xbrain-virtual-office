import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCommandIntent } from '../../worker/services/commandIntent';
import { createLocalOfficePersistence } from '../app/localPersistence';
import type { OfficeClientPort } from '../kernel/contracts/OfficeClientPort';
import type { OfficeWorldState } from '../kernel/ports/officeSave';
import type { SessionUser } from '../kernel/types/identity';
import { getPermissionDeniedReason } from '../modules/identity/domain/permissionPolicy';
import { createIdentityPort } from '../modules/identity/services/identityPort';
import { getItemDefinition } from '../modules/inventory';
import { createInventoryActions } from '../modules/inventory/services/clientActions';

async function setupOwnedPet(catalogName = 'Corgi Vàng Bản Giới Hạn') {
  const employee: SessionUser = {
    id: 'pet-owner',
    displayName: 'Pet Owner',
    accountType: 'employee',
    roles: ['employee'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 1,
  };
  const admin: SessionUser = {
    ...employee,
    id: 'catalog-admin',
    roles: ['employee', 'admin'],
  };
  let current = admin;
  const data = new Map<string, string>();
  const clock = { now: () => Date.UTC(2026, 11, 6) };
  const persistence = createLocalOfficePersistence({
    clock,
    currentSession: () => current,
    currentActorId: () => current.id,
    storage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    },
  });
  const petId = 'pet-corgi-office';
  assert.ok(catalogName.length > 18);
  const publication = parseCommandIntent(
    {
      expectedActorId: admin.id,
      command: {
        type: 'PUBLISH_CATALOG_ITEM',
        idempotencyKey: 'publish-corgi',
        payload: {
          itemId: petId,
          templateId: 'pet-corgi-gold',
          expectedVersion: 0,
          nameVi: catalogName,
          descriptionVi: 'Chú Corgi phiên bản văn phòng.',
          rank: 'S',
          primary: '#e09145',
          secondary: '#faf7f2',
          accent: '#f2a6a6',
          price: 2,
          shop: true,
          retired: false,
        },
      },
    },
    admin.id,
  );
  assert.equal(publication.type, 'PUBLISH_CATALOG_ITEM');
  const published = await persistence.submitCommand({
    ...publication,
    clientTimestamp: clock.now(),
    playerId: admin.id,
  });
  assert.equal(published.ok, true, published.errorVi);

  current = employee;
  const bought = await persistence.submitCommand({
    type: 'PURCHASE_ITEM',
    idempotencyKey: 'buy-corgi',
    playerId: employee.id,
    clientTimestamp: clock.now(),
    payload: { itemId: petId, quantity: 1 },
  });
  assert.equal(bought.ok, true, bought.errorVi);
  const snapshot = await persistence.loadSnapshot(employee.id);
  let profile = snapshot.profile;
  let world: OfficeWorldState = snapshot.world;
  assert.equal(profile.equippedPet, null);
  const asset = profile.inventoryAssets?.find(({ itemId }) => itemId === petId);
  assert.ok(asset);
  const item = getItemDefinition(petId, world.catalogRevisions);
  assert.equal(item?.nameVi, catalogName);

  let sequence = 0;
  const client: OfficeClientPort = {
    clock,
    identity: createIdentityPort(() => current),
    session: () => current,
    profile: () => profile,
    world: () => world,
    deskLayout: () => undefined,
    canEditDesk: () => false,
    permissionDeniedReason: getPermissionDeniedReason,
    submit: async (command, actorId) => {
      const intent = parseCommandIntent({ expectedActorId: actorId, command }, employee.id);
      assert.equal(intent.type, 'EQUIP_PET');
      assert.ok(intent.payload === null || intent.payload.nickname.length <= 18);
      const result = await persistence.submitCommand(
        {
          ...intent,
          playerId: actorId,
          clientTimestamp: command.clientTimestamp,
        },
        actorId,
      );
      ({ profile, world } = result);
      return result;
    },
    updateWorld: async () => world,
    makeCommandKey: (prefix) => `${prefix}:${++sequence}`,
    notify: () => {},
    play: () => {},
    getItemName: (_actorId, itemId) => getItemDefinition(itemId, world.catalogRevisions)?.nameVi,
  };
  return {
    actions: createInventoryActions(() => client),
    firstEquip: { petId, petAssetId: asset.assetId, accessoryId: null, nickname: item.nameVi },
    loadProfile: () => persistence.loadPlayerProfile(employee.id),
  };
}

test('first equip accepts a default nickname from a published pet name longer than 18 characters', async () => {
  const { actions, firstEquip, loadProfile } = await setupOwnedPet();
  const result = await actions.equipPet(firstEquip);
  assert.equal(result.ok, true, result.errorVi);
  const equipped = (await loadProfile()).equippedPet;
  assert.equal(equipped?.petId, firstEquip.petId);
  assert.equal(equipped?.petAssetId, firstEquip.petAssetId);
  assert.equal(equipped?.accessoryId, null);
  assert.equal(equipped.nickname, 'Corgi Vàng Bản Giớ');
});

test('first equip does not split an emoji at the nickname limit', async () => {
  const { actions, firstEquip, loadProfile } = await setupOwnedPet('12345678901234567🐕 Corgi');
  const result = await actions.equipPet(firstEquip);
  assert.equal(result.ok, true, result.errorVi);
  assert.equal((await loadProfile()).equippedPet?.nickname, '12345678901234567');
});

test('equip preserves a valid custom nickname and unequip clears the loadout', async () => {
  const { actions, firstEquip, loadProfile } = await setupOwnedPet();
  const custom = { ...firstEquip, nickname: 'Corgi văn phòng' };
  assert.ok(custom.nickname.length <= 18);
  assert.equal((await actions.equipPet(custom)).ok, true);
  assert.deepEqual((await loadProfile()).equippedPet, custom);
  assert.equal((await actions.equipPet(null)).ok, true);
  assert.equal((await loadProfile()).equippedPet, null);
});
