import assert from 'node:assert/strict';
import test from 'node:test';
import { applyOfficeCommand } from '../../shared/office/officeCommands';
import { createDefaultOfficeWorldState, createDefaultPlayerProfile } from '../../shared/world/persistenceDefaults';
import { isInventoryAsset } from '../kernel/types/inventoryAsset';
import type { PlayerProfileState } from '../kernel/ports/officeSave';
import { enhancedVoxelParts } from '../world/engine/enhancedVoxelAssets';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import { createEmptyDeskSlots, isClaimableA02Desk } from '../modules/customization';
import {
  getItemDefinition,
  createInventoryPort,
  inventoryFromAssets,
  migrateInventoryAssets,
} from '../modules/inventory';

test('recycling and deterministic upgrade mutate only the named instance', () => {
  const inventory = [
    { itemId: 'decor-cactus-mini', quantity: 1, acquiredAt: 12 },
    { itemId: 'decor-cactus-pink', quantity: 1, acquiredAt: 12 },
  ];
  const profile = {
    ...createDefaultPlayerProfile('alice', 20),
    inventory,
    inventoryAssets: migrateInventoryAssets('alice', inventory),
  };
  const [cactus, pink] = profile.inventoryAssets;
  const world = createDefaultOfficeWorldState(false, 20);
  const recycled = applyOfficeCommand(
    profile,
    world,
    {
      playerId: 'alice',
      clientTimestamp: 21,
      idempotencyKey: 'recycle',
      type: 'RECYCLE_ASSET',
      payload: { assetId: pink.assetId, expectedLevel: 0 },
    },
    21,
  );
  assert.equal(recycled.ok, true);
  assert.equal(
    recycled.profile.inventoryAssets?.find((asset) => asset.assetId === pink.assetId),
    undefined,
  );
  assert.equal(
    recycled.profile.inventoryAssets?.find((asset) => asset.itemId === 'material-polishing-kit')?.source,
    'recycle',
  );
  const upgrade = (key: string) => ({
    playerId: 'alice',
    clientTimestamp: 22,
    idempotencyKey: key,
    type: 'ENHANCE_ASSET' as const,
    payload: { assetId: cactus.assetId, expectedLevel: 0 },
  });
  const enhanced = applyOfficeCommand(recycled.profile, world, upgrade('enhance'), 22);
  assert.equal(enhanced.ok, true);
  assert.equal(enhanced.profile.walletBalance, profile.walletBalance - 20);
  assert.deepEqual(
    enhanced.profile.inventoryAssets?.find((asset) => asset.assetId === cactus.assetId),
    { ...cactus, enhancement: 1 },
  );
  assert.equal(
    enhanced.profile.inventory.some((item) => item.itemId === 'material-polishing-kit'),
    false,
  );
  assert.equal(applyOfficeCommand(enhanced.profile, world, upgrade('stale'), 23).ok, false);
  const deskId = OFFICE_MAP_DATA.desks.find((desk) => isClaimableA02Desk(desk))!.id;
  const claimed = applyOfficeCommand(
    enhanced.profile,
    world,
    {
      playerId: 'alice',
      clientTimestamp: 24,
      idempotencyKey: 'desk-claim',
      type: 'CLAIM_DESK',
      payload: { deskId, playerName: 'Alice' },
    },
    24,
  );
  assert.equal(claimed.ok, true, claimed.errorVi);
  const slots = {
    slot_01: cactus.itemId,
    slot_02: null,
    slot_03: null,
    slot_04: null,
    slot_05: null,
    slot_06: null,
    slot_07: null,
    slot_08: null,
  };
  const placed = applyOfficeCommand(
    claimed.profile,
    claimed.world,
    {
      playerId: 'alice',
      clientTimestamp: 25,
      idempotencyKey: 'desk-save',
      type: 'SAVE_DESK_LAYOUT',
      payload: { deskId, slots },
    },
    25,
  );
  assert.equal(placed.ok, true, placed.errorVi);
  assert.deepEqual(placed.world.deskLayouts[deskId].slotEnhancements, { slot_01: 1 });
  assert.deepEqual(placed.world.deskLayouts[deskId].slotDefinitionVersions, { slot_01: 1 });
  assert.equal(JSON.stringify(placed.world.deskLayouts[deskId]).includes(cactus.assetId), false);
  const duplicated = applyOfficeCommand(
    placed.profile,
    placed.world,
    {
      playerId: 'alice',
      clientTimestamp: 26,
      idempotencyKey: 'desk-duplicate',
      type: 'SAVE_DESK_LAYOUT',
      payload: { deskId, slots: { ...slots, slot_02: cactus.itemId } },
    },
    26,
  );
  assert.equal(duplicated.ok, false);
});

test('world enhancement uses deterministic palette variants and bounded geometry', () => {
  const cactus = getItemDefinition('decor-cactus-mini')!;
  const [base, light, detailed, advanced, master] = [0, 1, 4, 7, 10].map((level) => enhancedVoxelParts(cactus, level));
  assert.notDeepEqual(light.body, base.body);
  assert.equal(light.effects.length, 0);
  assert.ok(detailed.effects.length > light.effects.length && advanced.effects.length > detailed.effects.length);
  assert.ok(master.effects.length > advanced.effects.length);
  assert.deepEqual(master, enhancedVoxelParts(cactus, 10));
  assert.ok(master.effects.every((box) => box.pos.every(Number.isFinite)));
});

test('legacy inventory preserves counts and yields stable distinct instances, stacks and entitlements', () => {
  const inventory = [
    { itemId: 'decor-cactus-mini', quantity: 2, acquiredAt: 12 },
    { itemId: 'gift-iced-milk-coffee', quantity: 3, acquiredAt: 13 },
    { itemId: 'style-glasses-titan', quantity: 2, acquiredAt: 14 },
    { itemId: 'unknown-retired-item', quantity: 4, acquiredAt: 15 },
  ];
  const assets = migrateInventoryAssets('alice', inventory);
  assert.deepEqual(inventoryFromAssets(assets), inventory);
  assert.deepEqual(assets, migrateInventoryAssets('alice', inventory));
  assert.deepEqual(
    assets.map(({ kind }) => kind),
    ['instance', 'instance', 'stack', 'entitlement', 'legacy'],
  );
  assert.equal(new Set(assets.map(({ assetId }) => assetId)).size, assets.length);

  let profile: PlayerProfileState = { ...createDefaultPlayerProfile('alice', 20), inventory, inventoryAssets: assets };
  const inventoryPort = createInventoryPort({
    read: () => profile,
    write: (_, next) => {
      profile = next;
    },
  });
  assert.equal(inventoryPort.takeWorldItem('alice', 'style-glasses-titan', 0), null);
  assert.throws(() => inventoryPort.addItem('alice', 'style-glasses-titan', 21));
  const taken = inventoryPort.takeWorldItem('alice', 'decor-cactus-mini', 1);
  assert.equal(taken?.assetId, assets[1].assetId);
  assert.equal(inventoryPort.quantity('alice', 'decor-cactus-mini'), 1);
  inventoryPort.restoreWorldItem('alice', taken!);
  assert.equal(inventoryPort.quantity('alice', 'decor-cactus-mini'), 2);
  assert.equal(profile.inventoryAssets?.find((asset) => asset.assetId === taken!.assetId)?.acquiredAt, 12);
});

test('shared inventory asset validation retains the saved and held asset limits', () => {
  const asset = {
    itemId: 'decor-cactus-mini',
    assetId: 'cactus:1',
    kind: 'instance',
    source: 'shop',
    quantity: 1,
    acquiredAt: 0,
    definitionVersion: 0,
    enhancement: 100,
  };
  assert.equal(isInventoryAsset(asset), true);
  assert.equal(isInventoryAsset({ ...asset, kind: 'stack', quantity: 2 }), true);
  assert.equal(isInventoryAsset({ ...asset, assetId: 'a'.repeat(180) }), true);
  for (const invalid of [
    null,
    [],
    { ...asset, assetId: '' },
    { ...asset, assetId: 'a'.repeat(181) },
    { ...asset, itemId: '' },
    { ...asset, kind: 'other' },
    { ...asset, source: 'unknown' },
    { ...asset, quantity: 2 },
    { ...asset, quantity: 0 },
    { ...asset, acquiredAt: -1 },
    { ...asset, definitionVersion: Number.MAX_SAFE_INTEGER + 1 },
    { ...asset, enhancement: 101 },
    { ...asset, enhancement: 2.5 },
  ]) {
    assert.equal(isInventoryAsset(invalid), false);
  }
});

test('world-backed item selection preserves the exact desk asset without a legacy quantity', () => {
  const itemId = 'decor-cactus-mini';
  const deskId = 'test-desk';
  const inventory = [{ itemId, quantity: 2, acquiredAt: 12 }];
  const assets = migrateInventoryAssets('alice', inventory);
  let profile: PlayerProfileState = {
    ...createDefaultPlayerProfile('alice', 20),
    claimedDeskId: deskId,
    deskPlacementAssetIds: { slot_01: assets[0].assetId },
    inventory,
    inventoryAssets: assets,
  };
  const world = createDefaultOfficeWorldState(false, 20);
  world.deskLayouts[deskId] = {
    deskId,
    ownerId: 'alice',
    ownerName: 'Alice',
    slots: { ...createEmptyDeskSlots(), slot_01: itemId },
    version: 1,
    updatedAt: 20,
  };
  const draft = {
    read: () => profile,
    write: (_actor: string, next: PlayerProfileState) => {
      profile = next;
    },
  };
  const selected = (index: number) => ({ assetId: assets[index].assetId, expectedLevel: assets[index].enhancement });
  const port = createInventoryPort(draft, world.catalogRevisions, world);
  assert.equal(port.takeWorldItem('alice', itemId, undefined, selected(0)), null);
  assert.equal(createInventoryPort(draft).takeWorldItem('alice', itemId), null);
  assert.equal(port.takeWorldItem('alice', itemId, undefined, selected(1))?.assetId, assets[1].assetId);
  assert.deepEqual(
    profile.inventoryAssets?.map((asset) => asset.assetId),
    [assets[0].assetId],
  );
});
