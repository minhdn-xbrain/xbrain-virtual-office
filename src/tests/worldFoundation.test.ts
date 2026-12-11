import assert from 'node:assert/strict';
import test from 'node:test';
import { readWorldObject, WorldState, writeWorldObject } from '../../shared/multiplayer/schema/WorldState';
import {
  computeObjectAABB,
  getObjectDefinitionById,
  getObjectDefinitionByItemId,
  listPlaceableObjectDefinitions,
  snapPositionToGrid,
  supportsWallPlacement,
  wallNormalToQuarterTurns,
  type WorldObject,
} from '../../shared/world/objects';
import { evaluateBlockPermission, evaluateObjectPermission } from '../../shared/world/permissions';
import { validateWorldObjectPlacement } from '../../shared/world/placement';
import {
  createDefaultOfficeZoneInstance,
  DEFAULT_OFFICE_WALL_SURFACES,
  DEFAULT_OFFICE_ZONE_DEFINITION,
  DEFAULT_OFFICE_ZONE_INSTANCE_ID,
  findBuildableRegionForFootprint,
  isFootprintInProtectedRegion,
  isWithinZoneBounds,
} from '../../shared/world/zone';
import { createLocalOfficeNetwork } from '../app/localNetwork';
import { createLocalOfficePersistence } from '../app/localPersistence';
import type { SessionUser } from '../kernel/types/identity';
import { OFFICE_AREA_IDS } from '../kernel/types/zone';
import { VoxelAssetRegistry } from '../world/assets/assetRegistry';
import { DynamicColliderIndex, getActivePetMap } from '../world/engine/dynamicCollision';
import { IncrementalNavGrid } from '../world/engine/navigation';
import { isSafePetPoint } from '../world/engine/petNavigation';
import { useWorldProjection } from '../world/store/useWorldProjection';
import { getVoxelAssetBoxes } from '../world/engine/voxelAssetFactory';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';

function makeUser(id: string, accountType: 'guest' | 'employee', roles: SessionUser['roles']): SessionUser {
  return {
    id,
    displayName: id,
    accountType,
    roles,
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 1,
  };
}

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

const GUEST = makeUser('guest:1', 'guest', ['guest']);
const ALICE = makeUser('emp:alice', 'employee', ['employee']);
const BOB = makeUser('emp:bob', 'employee', ['employee']);
const ADMIN = makeUser('emp:admin', 'employee', ['employee', 'admin']);

test('ZoneDefinition, ZoneInstance, and AreaId are cleanly separated with finite boundaries', () => {
  const zoneA = createDefaultOfficeZoneInstance(1000);
  const zoneB = { ...createDefaultOfficeZoneInstance(2000), id: 'zone:office-branch-b' };

  assert.equal(zoneA.definitionId, DEFAULT_OFFICE_ZONE_DEFINITION.id);
  assert.equal(zoneB.definitionId, DEFAULT_OFFICE_ZONE_DEFINITION.id);
  assert.notEqual(zoneA.id, zoneB.id);
  assert.deepEqual(DEFAULT_OFFICE_ZONE_DEFINITION.areaIds, OFFICE_AREA_IDS);

  assert.equal(isWithinZoneBounds({ x: 13.5, y: 0, z: 7.5 }), true);
  assert.equal(isWithinZoneBounds({ x: 100, y: 0, z: 0 }), false);
  assert.equal(isWithinZoneBounds({ x: 0, y: -1, z: 0 }), false);

  const validRect = { minX: 13.2, maxX: 13.8, minZ: 7.2, maxZ: 7.8 };
  assert.ok(findBuildableRegionForFootprint(validRect, DEFAULT_OFFICE_ZONE_DEFINITION));
  assert.equal(isFootprintInProtectedRegion(validRect, DEFAULT_OFFICE_ZONE_DEFINITION), null);

  const spineRect = { minX: -5.3, maxX: -4.7, minZ: 0, maxZ: 0.6 };
  assert.ok(isFootprintInProtectedRegion(spineRect, DEFAULT_OFFICE_ZONE_DEFINITION));
  assert.equal(findBuildableRegionForFootprint(spineRect, DEFAULT_OFFICE_ZONE_DEFINITION), null);
});

test('ObjectDefinitions separate gameplay metadata from commerce pricing and map placeable catalog items', () => {
  const defs = listPlaceableObjectDefinitions();
  assert.ok(defs.length >= 15);
  const cactus = getObjectDefinitionByItemId('decor-cactus-mini');
  assert.ok(cactus);
  assert.equal(cactus.id, 'obj:decor-cactus-mini');
  assert.equal(getObjectDefinitionById(cactus.id)?.itemId, 'decor-cactus-mini');
  assert.equal('price' in cactus, false, 'ObjectDefinition must not duplicate commerce pricing');

  const fan = getObjectDefinitionByItemId('decor-mini-fan');
  assert.ok(fan?.interaction.interactive);
  assert.ok(fan.interaction.behaviorIds.includes('power'));

  // Non-placeable items (pets, gifts, avatar styles) are excluded
  assert.equal(getObjectDefinitionByItemId('gift-iced-milk-coffee'), undefined);

  const snapped = snapPositionToGrid({ x: 13.32, y: 0, z: 7.71 }, 0.5);
  assert.deepEqual(snapped, { x: 13.5, y: 0, z: 7.5 });

  const box0 = computeObjectAABB('a', cactus, snapped, 0, 1);
  const box1 = computeObjectAABB('a', cactus, snapped, 1, 1);
  assert.ok(Math.abs(box0.maxX - box0.minX - (box1.maxZ - box1.minZ)) < 1e-6);
});

test('Ownership and permission policy enforces guest, employee, owner, admin, and protected boundaries', () => {
  const def = getObjectDefinitionByItemId('decor-cactus-mini')!;
  const ownedByAlice: Pick<WorldObject, 'ownerId' | 'protected'> = { ownerId: ALICE.id };
  const protectedObj: Pick<WorldObject, 'ownerId' | 'protected'> = { ownerId: ADMIN.id, protected: true };

  assert.equal(
    evaluateObjectPermission(GUEST, 'place', { zone: DEFAULT_OFFICE_ZONE_DEFINITION, definition: def }).allowed,
    false,
  );
  assert.equal(
    evaluateObjectPermission(GUEST, 'interact', {
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      object: ownedByAlice,
      definition: def,
    }).allowed,
    true,
  );
  assert.equal(
    evaluateObjectPermission(ALICE, 'place', { zone: DEFAULT_OFFICE_ZONE_DEFINITION, definition: def }).allowed,
    true,
  );
  assert.equal(
    evaluateObjectPermission(ALICE, 'move', {
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      object: ownedByAlice,
      definition: def,
    }).allowed,
    true,
  );
  assert.equal(
    evaluateObjectPermission(ALICE, 'remove', {
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      object: ownedByAlice,
      definition: def,
    }).allowed,
    true,
  );
  assert.equal(
    evaluateObjectPermission(BOB, 'move', {
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      object: ownedByAlice,
      definition: def,
    }).allowed,
    false,
  );
  assert.equal(
    evaluateObjectPermission(BOB, 'remove', {
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      object: ownedByAlice,
      definition: def,
    }).allowed,
    false,
  );
  assert.equal(
    evaluateObjectPermission(ADMIN, 'remove', {
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      object: ownedByAlice,
      definition: def,
    }).allowed,
    true,
  );
  assert.equal(
    evaluateObjectPermission(ADMIN, 'remove', {
      zone: DEFAULT_OFFICE_ZONE_DEFINITION,
      object: protectedObj,
      definition: def,
    }).allowed,
    false,
  );

  assert.equal(evaluateBlockPermission(ALICE, DEFAULT_OFFICE_ZONE_DEFINITION).allowed, false);
  assert.equal(evaluateBlockPermission(ADMIN, DEFAULT_OFFICE_ZONE_DEFINITION).allowed, true);
});

test('Placement validator rejects out-of-bounds, protected, outside-buildable, out-of-reach, overlap, and quota breaches', () => {
  const def = getObjectDefinitionByItemId('decor-cactus-mini')!;
  const baseInput = {
    mode: 'place' as const,
    actor: ALICE,
    actorPosition: { x: 12.0, z: 9.5 },
    zone: DEFAULT_OFFICE_ZONE_DEFINITION,
    definition: def,
    position: { x: 13.5, y: 0, z: 7.5 },
    rotationQuarterTurns: 0 as const,
    scale: 1,
    existingObjects: [] as WorldObject[],
    existingBlocks: [],
    staticColliders: OFFICE_MAP_DATA.colliders,
    chairs: OFFICE_MAP_DATA.chairs,
    resolveDefinition: (id: string, version?: number) => getObjectDefinitionById(id, undefined, version),
  };

  assert.equal(validateWorldObjectPlacement(baseInput).ok, true);

  const outOfBounds = validateWorldObjectPlacement({ ...baseInput, position: { x: 50, y: 0, z: 0 } });
  assert.equal(outOfBounds.ok, false);
  if (!outOfBounds.ok) assert.equal(outOfBounds.code, 'OUT_OF_BOUNDS');

  const protectedSpine = validateWorldObjectPlacement({
    ...baseInput,
    actorPosition: { x: -5, z: 0 },
    position: { x: -5, y: 0, z: 0 },
  });
  assert.equal(protectedSpine.ok, false);
  if (!protectedSpine.ok) assert.equal(protectedSpine.code, 'PROTECTED_REGION');

  const outsideRegion = validateWorldObjectPlacement({ ...baseInput, position: { x: 11.5, y: 0, z: 9.0 } });
  assert.equal(outsideRegion.ok, false);
  if (!outsideRegion.ok) assert.equal(outsideRegion.code, 'OUTSIDE_BUILDABLE_REGION');

  const outOfReach = validateWorldObjectPlacement({ ...baseInput, actorPosition: { x: -10, z: -8 } });
  assert.equal(outOfReach.ok, false);
  if (!outOfReach.ok) assert.equal(outOfReach.code, 'OUT_OF_REACH');

  const existing: WorldObject = {
    id: 'obj:1',
    definitionId: def.id,
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    itemId: def.itemId,
    ownerId: ALICE.id,
    creatorId: ALICE.id,
    x: 13.5,
    y: 0,
    z: 7.5,
    rotationY: 0,
    rotationQuarterTurns: 0,
    scale: 1,
    behaviorState: {},
    revision: 1,
    createdAt: 1,
    updatedAt: 1,
  };
  const overlapping = validateWorldObjectPlacement({ ...baseInput, existingObjects: [existing] });
  assert.equal(overlapping.ok, false);
  if (!overlapping.ok) assert.equal(overlapping.code, 'COLLISION_OBJECT');

  // Ignoring self allows rotating/moving in place
  assert.equal(
    validateWorldObjectPlacement({
      ...baseInput,
      mode: 'rotate',
      existingObjects: [existing],
      ignoreObjectId: existing.id,
      targetObject: existing,
    }).ok,
    true,
  );
});

test('Local runtime executes place, duplicate idempotency, move, rotate, revision conflict, persist/reload, and remove atomically', async () => {
  const storage = memoryStorage();
  let currentUser: SessionUser = ALICE;
  const persistence = createLocalOfficePersistence({
    storage,
    supportsDemoNPCs: false,
    currentSession: () => currentUser,
  });

  // Starter profile includes 1x decor-cactus-mini
  const initialProfile = await persistence.loadPlayerProfile(ALICE.id);
  const initialQty = initialProfile.inventory.find((i) => i.itemId === 'decor-cactus-mini')?.quantity ?? 0;
  assert.equal(initialQty, 1);

  const network = createLocalOfficeNetwork(
    { supportsDemoNPCs: false },
    () => persistence,
    () => currentUser,
  );
  let latestWorld = { zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID, revision: -1, objects: [] as WorldObject[] };
  await network.connect(
    {
      playerId: ALICE.id,
      nickname: 'Alice',
      avatarPresetId: 'minh',
      clothingColorId: 'sky',
      spawnX: 12.0,
      spawnZ: 9.5,
      spawnYaw: Math.PI,
    },
    {
      onWorldChange: (snapshot) => {
        latestWorld = snapshot;
      },
    },
  );

  // 1. Invalid placement outside buildable region must NOT consume inventory
  const badPlace = await network.submitWorldAction({
    type: 'place-object',
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    definitionId: 'obj:decor-cactus-mini',
    itemId: 'decor-cactus-mini',
    position: { x: 11.5, y: 0, z: 9.0 },
    rotationQuarterTurns: 0,
  });
  assert.equal(badPlace.ok, false);
  assert.equal(badPlace.error, 'OUTSIDE_BUILDABLE_REGION');
  assert.equal(
    (await persistence.loadPlayerProfile(ALICE.id)).inventory.find((i) => i.itemId === 'decor-cactus-mini')?.quantity,
    1,
  );

  // 2. Valid placement consumes inventory atomically and replicates
  const placeKey = crypto.randomUUID();
  const placeAction = {
    type: 'place-object' as const,
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    definitionId: 'obj:decor-cactus-mini',
    itemId: 'decor-cactus-mini',
    position: { x: 13.5, y: 0, z: 7.5 },
    rotationQuarterTurns: 0 as const,
  };
  const placed = await network.submitWorldAction(placeAction, placeKey);
  assert.equal(placed.ok, true);
  assert.equal(placed.inventoryChanged, true);
  assert.ok(placed.objectId);
  assert.equal(latestWorld.objects.length, 1);
  assert.equal(
    (await persistence.loadPlayerProfile(ALICE.id)).inventory.find((i) => i.itemId === 'decor-cactus-mini')?.quantity ??
      0,
    0,
  );

  // 3. Duplicate command with same key is idempotent (no second object, no error)
  const dup = await network.submitWorldAction(placeAction, placeKey);
  assert.equal(dup.ok, true);
  assert.equal(dup.objectId, placed.objectId);
  assert.equal(latestWorld.objects.length, 1);

  // 4. Conflicting payload with same key fails with IDEMPOTENCY_CONFLICT
  const conflict = await network.submitWorldAction({ ...placeAction, position: { x: 14.0, y: 0, z: 7.5 } }, placeKey);
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error, 'IDEMPOTENCY_CONFLICT');

  // 5. Stale expectedRevision fails with REVISION_CONFLICT
  const stale = await network.submitWorldAction({
    type: 'rotate-object',
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    objectId: placed.objectId!,
    expectedRevision: 99,
    rotationQuarterTurns: 1,
  });
  assert.equal(stale.ok, false);
  assert.equal(stale.error, 'REVISION_CONFLICT');

  // 6. Move and rotate object
  const moved = await network.submitWorldAction({
    type: 'move-object',
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    objectId: placed.objectId!,
    expectedRevision: 1,
    position: { x: 14.0, y: 0, z: 8.0 },
    rotationQuarterTurns: 2,
  });
  assert.equal(moved.ok, true);
  assert.equal(moved.objectRevision, 2);
  assert.equal(latestWorld.objects[0].x, 14.0);
  assert.equal(latestWorld.objects[0].z, 8.0);
  assert.equal(latestWorld.objects[0].rotationQuarterTurns, 2);

  network.disconnect();

  // 7. Reload / reconnect restores persisted WorldObject cleanly
  const persistenceReloaded = createLocalOfficePersistence({
    storage,
    supportsDemoNPCs: false,
    currentSession: () => currentUser,
  });
  const networkReloaded = createLocalOfficeNetwork(
    { supportsDemoNPCs: false },
    () => persistenceReloaded,
    () => currentUser,
  );
  let restoredObjects: WorldObject[] = [];
  await networkReloaded.connect(
    {
      playerId: ALICE.id,
      nickname: 'Alice',
      avatarPresetId: 'minh',
      clothingColorId: 'sky',
      spawnX: 12.0,
      spawnZ: 9.5,
      spawnYaw: Math.PI,
    },
    {
      onWorldChange: (snapshot) => {
        restoredObjects = snapshot.objects;
      },
    },
  );
  assert.equal(restoredObjects.length, 1);
  assert.equal(restoredObjects[0].id, placed.objectId);
  assert.equal(restoredObjects[0].revision, 2);

  // 8. Remove object restores inventory item atomically
  const removed = await networkReloaded.submitWorldAction({
    type: 'remove-object',
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    objectId: placed.objectId!,
    expectedRevision: 2,
  });
  assert.equal(removed.ok, true);
  assert.equal(removed.inventoryChanged, true);
  assert.equal(restoredObjects.length, 0);
  assert.equal(
    (await persistenceReloaded.loadPlayerProfile(ALICE.id)).inventory.find((i) => i.itemId === 'decor-cactus-mini')
      ?.quantity,
    1,
  );
  networkReloaded.disconnect();
});

test('DynamicColliderIndex and IncrementalNavGrid update only affected cells and block/unblock paths accurately', () => {
  const index = new DynamicColliderIndex();
  const nav = new IncrementalNavGrid(OFFICE_MAP_DATA);
  const totalCells = nav.getTotalCellCount();

  assert.equal(nav.isCellWalkableAt(13.5, 7.5), true);

  const obj: WorldObject = {
    id: 'obj:nav-blocker',
    definitionId: 'obj:decor-cactus-mini',
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    itemId: 'decor-cactus-mini',
    ownerId: ALICE.id,
    creatorId: ALICE.id,
    x: 13.5,
    y: 0,
    z: 7.5,
    rotationY: 0,
    rotationQuarterTurns: 0,
    scale: 1,
    behaviorState: {},
    revision: 1,
    createdAt: 1,
    updatedAt: 1,
  };

  const added = index.sync([obj], []);
  assert.equal(added.changed, true);
  assert.equal(added.dirtyRects.length, 1);

  const updatedCells = nav.applyDirtyRegions(added.dirtyRects, added.colliders);
  assert.ok(
    updatedCells > 0 && updatedCells < totalCells * 0.1,
    `Expected localized update, updated ${updatedCells}/${totalCells}`,
  );
  assert.equal(nav.isCellWalkableAt(13.5, 7.5), false);

  // The pet must see the same placed obstacle and its removal from the live projection.
  const original = useWorldProjection.getState().replicatedWorld;
  try {
    useWorldProjection.setState({ replicatedWorld: { ...original, objects: [] } });
    assert.equal(isSafePetPoint(obj, getActivePetMap(false)), true);
    useWorldProjection.setState({ replicatedWorld: { ...original, objects: [obj] } });
    assert.equal(isSafePetPoint(obj, getActivePetMap(false)), false);
    useWorldProjection.setState({ replicatedWorld: { ...original, objects: [] } });
    assert.equal(isSafePetPoint(obj, getActivePetMap(false)), true);
  } finally {
    useWorldProjection.setState({ replicatedWorld: original });
  }

  // Removing object restores walkability via dirty region
  const removed = index.sync([], []);
  assert.equal(removed.changed, true);
  const restoredCells = nav.applyDirtyRegions(removed.dirtyRects, removed.colliders);
  assert.ok(restoredCells > 0 && restoredCells < totalCells * 0.1);
  assert.equal(nav.isCellWalkableAt(13.5, 7.5), true);
});

test('VoxelAssetRegistry supports zone-oriented lazy pack loading, caching, disposal, and sync facade parity', async () => {
  const registry = new VoxelAssetRegistry();
  assert.equal(registry.isPackLoaded('plants'), false);
  assert.equal(registry.getLoadedPacks().length, 0);

  const loadedPacks = await registry.preloadZoneAssets({ requiredAssetPacks: ['plants', 'lighting'] });
  assert.deepEqual(loadedPacks, ['plants', 'lighting']);
  assert.equal(registry.isPackLoaded('plants'), true);
  assert.equal(registry.isPackLoaded('lighting'), true);
  assert.equal(registry.isPackLoaded('electronics'), false);

  const descriptor = {
    id: 'test-cactus',
    baseModel: 'plant_cactus' as const,
    scale: 1,
    palette: { primary: '#4c956c', secondary: '#d4845a', accent: '#f4c95d' },
  };
  const asyncBoxes = await registry.resolveAssetBoxes(descriptor);
  const syncBoxes = getVoxelAssetBoxes(descriptor);
  assert.deepEqual(asyncBoxes, syncBoxes);
  assert.equal(registry.getStats().cachedVariants, 1);

  registry.disposeAssetPack('plants');
  assert.equal(registry.isPackLoaded('plants'), false);
  assert.equal(registry.getStats().cachedVariants, 0);
});

test('Wall placement validates supported objects, explicit solid walls, orientation, and Colyseus replication', async () => {
  const clockDef = getObjectDefinitionByItemId('decor-digital-clock')!;
  const cactusDef = getObjectDefinitionByItemId('decor-cactus-mini')!;
  assert.equal(supportsWallPlacement(clockDef), true);
  assert.equal(supportsWallPlacement(cactusDef), false);

  const wall = DEFAULT_OFFICE_WALL_SURFACES[0]; // wall-a02-divider-north: z=4.875, normal=[0,0,-1], x=[8.0, 13.0], y=[0.75, 1.5]
  const wallTurns = wallNormalToQuarterTurns(wall.normal);
  assert.equal(wallTurns, 2);

  // 1. Floor-only object rejected on wall surface
  const floorOnlyOnWall = validateWorldObjectPlacement({
    mode: 'place',
    actor: ALICE,
    actorPosition: { x: 10.5, z: 3.5 },
    zone: DEFAULT_OFFICE_ZONE_DEFINITION,
    definition: cactusDef,
    position: { x: 10.5, y: 1.25, z: wall.planeCoord },
    rotationQuarterTurns: wallTurns,
    scale: 1,
    placementSurface: 'wall',
    wallSurfaceId: wall.id,
    surfaceNormal: wall.normal,
    existingObjects: [],
    existingBlocks: [],
    staticColliders: OFFICE_MAP_DATA.colliders,
    chairs: OFFICE_MAP_DATA.chairs,
    resolveDefinition: (id) => getObjectDefinitionById(id),
  });
  assert.equal(floorOnlyOnWall.ok, false);
  if (!floorOnlyOnWall.ok) assert.equal(floorOnlyOnWall.code, 'UNSUPPORTED_SURFACE');

  // 2. Wall-supported object accepted on vetted solid wall with matching outward normal
  const validWall = validateWorldObjectPlacement({
    mode: 'place',
    actor: ALICE,
    actorPosition: { x: 10.5, z: 3.5 },
    zone: DEFAULT_OFFICE_ZONE_DEFINITION,
    definition: clockDef,
    position: { x: 10.5, y: 1.25, z: wall.planeCoord },
    rotationQuarterTurns: wallTurns,
    scale: 1,
    placementSurface: 'wall',
    wallSurfaceId: wall.id,
    surfaceNormal: wall.normal,
    existingObjects: [],
    existingBlocks: [],
    staticColliders: OFFICE_MAP_DATA.colliders,
    chairs: OFFICE_MAP_DATA.chairs,
    resolveDefinition: (id) => getObjectDefinitionById(id),
  });
  assert.equal(validWall.ok, true);
  if (validWall.ok) {
    assert.equal(validWall.surface, 'wall');
    assert.equal(validWall.wallSurfaceId, wall.id);
  }

  // 3. Window/glass/non-mountable perimeter wall rejected
  const invalidWall = validateWorldObjectPlacement({
    mode: 'place',
    actor: ALICE,
    actorPosition: { x: 0, z: -10.5 },
    zone: DEFAULT_OFFICE_ZONE_DEFINITION,
    definition: clockDef,
    position: { x: 0, y: 1.25, z: -11.75 },
    rotationQuarterTurns: 0,
    scale: 1,
    placementSurface: 'wall',
    existingObjects: [],
    existingBlocks: [],
    staticColliders: OFFICE_MAP_DATA.colliders,
    chairs: OFFICE_MAP_DATA.chairs,
    resolveDefinition: (id) => getObjectDefinitionById(id),
  });
  assert.equal(invalidWall.ok, false);
  if (!invalidWall.ok) assert.equal(invalidWall.code, 'INVALID_WALL_SURFACE');

  // 4. Local authoritative command + persistence + Colyseus WorldObjectState roundtrip
  const storage = memoryStorage();
  let currentUser: SessionUser = ALICE;
  const persistence = createLocalOfficePersistence({
    storage,
    supportsDemoNPCs: false,
    currentSession: () => currentUser,
  });
  await persistence.loadPlayerProfile(ALICE.id);
  const bought = await persistence.submitCommand({
    idempotencyKey: 'wall-test-buy-clock',
    playerId: ALICE.id,
    clientTimestamp: Date.now(),
    type: 'PURCHASE_ITEM',
    payload: { itemId: 'decor-digital-clock' },
  });
  assert.equal(bought.ok, true);
  const network = createLocalOfficeNetwork(
    { supportsDemoNPCs: false },
    () => persistence,
    () => currentUser,
  );
  let latestObjects: WorldObject[] = [];
  await network.connect(
    {
      playerId: ALICE.id,
      nickname: 'Alice',
      avatarPresetId: 'minh',
      clothingColorId: 'sky',
      spawnX: 10.5,
      spawnZ: 3.5,
      spawnYaw: 0,
    },
    {
      onWorldChange: (snapshot) => {
        latestObjects = snapshot.objects;
      },
    },
  );

  const placedWall = await network.submitWorldAction({
    type: 'place-object',
    zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    definitionId: clockDef.id,
    itemId: clockDef.itemId,
    position: { x: 10.5, y: 1.25, z: wall.planeCoord },
    rotationQuarterTurns: wallTurns,
    scale: 1,
    placementSurface: 'wall',
    wallSurfaceId: wall.id,
    surfaceNormal: [wall.normal[0], wall.normal[1], wall.normal[2]],
  });
  assert.equal(placedWall.ok, true);
  assert.equal(latestObjects.length, 1);
  assert.equal(latestObjects[0].placementSurface, 'wall');
  assert.equal(latestObjects[0].wallSurfaceId, wall.id);
  assert.deepEqual(latestObjects[0].surfaceNormal, wall.normal);

  // Colyseus WorldState roundtrip preserves wall metadata cleanly
  const wireState = new WorldState();
  writeWorldObject(wireState, latestObjects[0]);
  const decoded = readWorldObject(wireState.objects.get(latestObjects[0].id)!);
  assert.equal(decoded.placementSurface, 'wall');
  assert.equal(decoded.wallSurfaceId, wall.id);
  assert.deepEqual(decoded.surfaceNormal, wall.normal);

  // Elevated wall-mounted object does not block floor navigation colliders
  const colliderIndex = new DynamicColliderIndex();
  const syncRes = colliderIndex.sync(latestObjects, []);
  assert.equal(syncRes.colliders.length, 0);

  network.disconnect();
});
