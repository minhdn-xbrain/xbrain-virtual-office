import assert from 'node:assert/strict';
import test from 'node:test';
import { applyOfficeCommand } from '../../shared/office/officeCommands';
import { createDefaultOfficeWorldState, createDefaultPlayerProfile } from '../../shared/world/persistenceDefaults';
import { applyPlacedItemMutation, interactWithPlacedItem } from '../../shared/world/worldItemAuthority';
import type {
  EconomyCommandType,
  OfficeCommandPayloads,
  OfficeWorldState,
  PlayerProfileState,
} from '../kernel/ports/officeSave';
import { createEmptyDeskSlots, getDeskSlotWorldTransform, isClaimableA02Desk } from '../modules/customization';
import { migrateInventoryAssets, reservedInventoryAssets } from '../modules/inventory';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';

const now = Date.UTC(2026, 11, 4);
const owner = 'desk-move-owner';
const neighbor = 'desk-move-neighbor';
const [deskA, deskB] = OFFICE_MAP_DATA.desks.filter(isClaimableA02Desk);
const itemId = 'decor-lamp-warm-led';

function run<K extends EconomyCommandType>(
  { profile, world }: { profile: PlayerProfileState; world: OfficeWorldState },
  offset: number,
  type: K,
  payload: OfficeCommandPayloads[K],
) {
  const at = now + offset;
  return applyOfficeCommand(
    profile,
    world,
    { type, payload, playerId: profile.playerId, idempotencyKey: `${type}:${at}`, clientTimestamp: at },
    at,
  );
}

function furnishedDesk() {
  const inventory = [{ itemId, quantity: 2, acquiredAt: now }];
  const [plain, second] = migrateInventoryAssets(owner, inventory);
  const enhanced = { ...second, enhancement: 4 };
  const profile = { ...createDefaultPlayerProfile(owner, now), inventory, inventoryAssets: [plain, enhanced] };
  const world = createDefaultOfficeWorldState(false, now);
  const claimed = run({ profile, world }, 1, 'CLAIM_DESK', { deskId: deskA.id, playerName: 'Owner' });
  assert.equal(claimed.ok, true, claimed.errorVi);
  const saved = run(claimed, 2, 'SAVE_DESK_LAYOUT', {
    deskId: deskA.id,
    expectedVersion: claimed.world.deskLayouts[deskA.id].version,
    slots: { ...createEmptyDeskSlots(), slot_01: itemId },
    slotAssets: { slot_01: enhanced.assetId },
  });
  assert.equal(saved.ok, true, saved.errorVi);
  const layout = saved.world.deskLayouts[deskA.id];
  assert.deepEqual(saved.profile.deskPlacementAssetIds, { slot_01: enhanced.assetId });
  assert.deepEqual(layout.slotEnhancements, { slot_01: enhanced.enhancement });
  assert.deepEqual(layout.slotDefinitionVersions, { slot_01: enhanced.definitionVersion });
  const instance = layout.slotInstances?.slot_01;
  assert.ok(instance);
  assert.equal(instance.behaviors.power, false);
  const mutation = interactWithPlacedItem(
    owner,
    getDeskSlotWorldTransform(deskA, 'slot_01'),
    { instanceId: instance.id, expectedVersion: instance.version, behaviorId: 'power' },
    saved.world,
    saved.profile,
    undefined,
    now + 3,
  );
  assert.ok(mutation.ok && mutation.layout);
  assert.deepEqual(mutation.layout.slotInstances?.slot_01, {
    ...instance,
    version: instance.version + 1,
    behaviors: { power: true },
  });
  return { profile: saved.profile, world: applyPlacedItemMutation(saved.world, mutation.layout), plain, enhanced };
}

test('moving to a vacant A02 desk carries the chosen decor instance but not its showcase', () => {
  const furnished = furnishedDesk();
  const published = run(furnished, 4, 'SET_DESK_SHOWCASE', { visible: true, title: 'Original desk', theme: 'cozy' });
  assert.equal(published.ok, true, published.errorVi);
  const voted = run(
    { profile: createDefaultPlayerProfile(neighbor, now), world: published.world },
    5,
    'VOTE_DESK_SHOWCASE',
    { deskId: deskA.id },
  );
  assert.equal(voted.ok, true, voted.errorVi);
  const original = voted.world.deskLayouts[deskA.id];
  assert.equal(original.showcase?.publishedAt, now + 4);
  assert.equal(original.showcaseScore?.total, 1);
  assert.equal(voted.world.deskLayouts[deskB.id], undefined);

  const moved = run({ profile: published.profile, world: voted.world }, 6, 'CLAIM_DESK', {
    deskId: deskB.id,
    playerName: 'Owner',
  });
  assert.equal(moved.ok, true, moved.errorVi);
  assert.deepEqual(
    moved.profile.deskPlacementAssetIds,
    { slot_01: furnished.enhanced.assetId },
    'moving must retain the explicit private binding to the enhanced second copy',
  );
  assert.equal(moved.profile.claimedDeskId, deskB.id);
  assert.equal(moved.world.deskLayouts[deskA.id], undefined);
  assert.equal(moved.world.deskOwners[deskA.id], undefined);
  assert.deepEqual(moved.world.deskOwners[deskB.id], { ownerId: owner, ownerName: 'Owner' });
  const destination = moved.world.deskLayouts[deskB.id];
  assert.equal(destination.deskId, deskB.id);
  assert.equal(destination.version, 1);
  assert.equal(destination.updatedAt, now + 6);
  assert.deepEqual(destination.slots, original.slots);
  assert.deepEqual(destination.slotEnhancements, original.slotEnhancements);
  assert.deepEqual(destination.slotDefinitionVersions, original.slotDefinitionVersions);
  assert.deepEqual(destination.slotInstances, original.slotInstances);
  assert.equal(destination.showcase, undefined);
  assert.equal(destination.showcaseScore, undefined);
  const publicLayout = JSON.stringify(destination);
  assert.equal(publicLayout.includes(furnished.enhanced.assetId), false);
  assert.equal(publicLayout.includes(furnished.plain.assetId), false);
  assert.deepEqual(reservedInventoryAssets(moved.profile, moved.world), new Map([[furnished.enhanced.assetId, 1]]));
});

test('failed moves leave the placement intact and releasing the desk unreserves the instance', () => {
  const furnished = furnishedDesk();
  const occupied = run(
    { profile: createDefaultPlayerProfile(neighbor, now), world: furnished.world },
    4,
    'CLAIM_DESK',
    { deskId: deskB.id, playerName: 'Neighbor' },
  );
  assert.equal(occupied.ok, true, occupied.errorVi);
  const before = { profile: furnished.profile, world: occupied.world };
  for (const [offset, deskId] of [deskB.id, 'not-a-real-desk'].entries()) {
    const rejected = run(before, 5 + offset, 'CLAIM_DESK', { deskId, playerName: 'Owner' });
    assert.equal(rejected.ok, false);
    assert.deepEqual(rejected.profile, before.profile);
    assert.deepEqual(rejected.world, before.world);
  }

  const released = run(before, 7, 'RELEASE_DESK', { deskId: deskA.id });
  assert.equal(released.ok, true, released.errorVi);
  assert.equal(released.profile.claimedDeskId, null);
  assert.deepEqual(released.profile.deskPlacementAssetIds, {});
  assert.equal(released.world.deskLayouts[deskA.id], undefined);
  assert.deepEqual(released.world.deskLayouts[deskB.id], before.world.deskLayouts[deskB.id]);
  assert.equal(reservedInventoryAssets(released.profile, released.world).size, 0);
});
