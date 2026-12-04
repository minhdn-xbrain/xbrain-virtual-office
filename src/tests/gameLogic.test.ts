import { getLocalDateKey } from '../kernel/types/dateKeys';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CENTRAL_SPINE_CORRIDOR,
  OFFICE_CAPACITY_SUMMARY,
  OFFICE_MAP_DATA,
  VOXEL_SIZE,
  WORKSPACE_POD_SPEC,
} from '../world/map/officeMapData';
import {
  circleIntersectsAABB,
  computeCameraRelativeMoveVector,
  computeIsometricMoveVector,
  findZoneAtPosition,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from '../world/engine/movement';
import {
  buildCameraObstacleBoxes,
  computeMatchedOrthoZoom,
  computeMatchedPerspectiveDistance,
  getNextCameraMode,
  intersectRayAabb,
  projectCameraBasisToXZ,
  resolveThirdPersonCameraDistance,
} from '../world/engine/cameraMath';
import { audioManager } from '../world/engine/audioManager';
import { applySnapSlotPickup, applySnapSlotPlacement, canPlaceItemInSlot, computeChairAnimationOffset, computeSafeStandPosition, findNearestAvailableChair, isWorkstationChair, normalizeKeySafe, resolveContextualInteraction } from '../world/engine/interaction';
import {
  sanitizeChatMessage,
  appendUniqueChatMessage,
  getChannelForZone,
  getChannelLabelVi,
  PROXIMITY_CHAT_RADIUS_M,
  shouldDeliverChatMessage,
  getNpcGiftThankYouLine,
} from '../modules/social';
import {
  isCeilingVisibleForCameraMode,
  isDeskLampIlluminated,
  isMonitorActivelyGlowing,
  LIGHTING_PRESETS,
} from '../world/engine/lighting';
import {
  findSafeApproachPoint,
  findWalkablePath,
  isPointBlocked,
  validateOfficeMapData,
} from '../world/engine/navigation';

import {
  applyGomokuMove,
  checkGomokuWinner,
  createGomokuBoard,
  GOMOKU_SIZE,
  isGomokuDraw,
  isValidGomokuMove,
  selectBotGomokuMove,
  mergeLeaderboardScore,
  createInitialSnakeState,
  queueSnakeDirection,
  stepSnakeState,
  createInitialTetrisState,
  hardDropTetrisPiece,
  moveTetrisPiece,
  rotateTetrisPiece,
  tickTetrisGravity,
  createInitialMemoryState,
  flipMemoryCard,
  resolveMemoryMismatch,
} from '../modules/activities/minigames';
import { WORKING_STATUSES } from '../world/config/officeContent';
import type { SnapSlotState } from '../world/types/worldTypes';
import type { ZoneId } from '../kernel/types/zone';
import { createLocalOfficeNetwork } from '../app/localNetwork';
import { getCatalogItemById, ITEM_CATALOG } from '../modules/inventory';
import { ARCADE_STATIONS } from '../world/config/arcadeStations';
import {
  ALL_VOXEL_BASE_MODELS,
  buildPetAccessoryBoxes,
  getVoxelAssetBoxes,
} from '../world/engine/voxelAssetFactory';
import {
  DEFAULT_GRAPHICS_QUALITY,
  GRAPHICS_PRESETS,
  GRAPHICS_QUALITY_ORDER,
  getGraphicsPreset,
  isValidGraphicsQuality,
} from '../world/engine/graphicsSettings';
import {
  DAILY_GAME_COIN_CAP,
  DEFAULT_GAME_COOLDOWN_MS,
  evaluateGameReward,
  normalizeDailyCaps,
  INITIAL_WALLET_COINS,
} from '../modules/economy';


import { SCHEMA_VERSION } from '../kernel/ports/officeSave';
import { createLocalOfficePersistence } from '../app/localPersistence';
import { createDefaultOfficeWorldState, createDefaultPlayerProfile } from '../app/persistenceDefaults';
import { applyOfficeCommand } from '../app/officeCommands';



import {
  DESK_SLOT_DEFINITIONS,
  DESK_SURFACE_Y,
  claimDeskInWorld,
  createEmptyDeskSlots,
  getClaimableA02Desks,
  getDeskSlotWorldTransform,
  isItemDeskPlaceable,
  releaseDeskInWorld,
  updateDeskSlotsInWorld,
  ALL_DESK_VARIANTS,
  DESK_VARIANT_META,
  buildDeskVariantMap,
  getDeskMatSpecForVariant,
  getDeskVariantForId,
  resolveVisibleDefaultDeskProps,
} from '../modules/customization';
import {
  PET_RADIUS,
  PET_REST_IDLE_SECONDS,
  computeNextPetState,
  createInitialPetSimState,
  type PetSimState,
} from '../world/engine/petBehavior';
import { ACHIEVEMENT_DEFINITIONS } from '../modules/activities/achievements';
import { DAILY_QUEST_DEFINITIONS, HIDDEN_OBJECT_REWARD_OC, getDailyHiddenObjects, SEASONAL_EVENTS } from '../modules/activities/quests';


import { getSeasonalWorldProps } from '../world/config/seasonalProps';
import {
  CORPORATE_COZY_PALETTE,
  collectAllPaletteColors,
  hashStringDeterministic,
  isValidHexColor,
  pickDeterministicShade,
} from '../world/engine/palette';

import {
  ORTHO_LOD_THRESHOLDS,
  PERSPECTIVE_LOD_THRESHOLDS,
  areMicroDetailsVisible,
  getAmbientAnimationScale,
  isGameplayCriticalCategory,
  resolveCameraLodTier,
  resolveOrthoLodTier,
  resolvePerspectiveLodTier,
  shouldRenderVisualObject,
  type VisualObjectCategory,
} from '../world/engine/visualLod';

function isAlignedToGrid(value: number, grid: number): boolean {
  const ratio = value / grid;
  return Math.abs(ratio - Math.round(ratio)) < 1e-6;
}

// =============================================================================
// 1. CORE ENGINE REGRESSION TESTS (12 ORIGINAL ARCHITECTURAL INVARIANTS)
// =============================================================================

test('isometric movement normalizes diagonal speed to unit length', () => {
  const cardinal = computeIsometricMoveVector({
    forward: true,
    backward: false,
    left: false,
    right: false,
  });
  const diagonal = computeIsometricMoveVector({
    forward: true,
    backward: false,
    left: false,
    right: true,
  });

  assert.equal(cardinal.moving, true);
  assert.equal(diagonal.moving, true);
  assert.ok(Math.abs(Math.hypot(cardinal.dx, cardinal.dz) - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(diagonal.dx, diagonal.dz) - 1) < 1e-6);
  // Forward + Right in (+X,+Y,+Z) isometric view moves strictly along -Z (North)
  assert.ok(Math.abs(diagonal.dx) < 1e-6);
  assert.ok(diagonal.dz < -0.99);
});

test('spawn point is completely clear of all colliders and inside Reception (A01)', () => {
  const { x, z } = OFFICE_MAP_DATA.spawnPoint;
  for (const box of OFFICE_MAP_DATA.colliders) {
    assert.equal(
      circleIntersectsAABB(x, z, PLAYER_RADIUS, box),
      false,
      `Spawn collides with ${box.id}`,
    );
  }
  const zone = findZoneAtPosition(x, z, OFFICE_MAP_DATA.zones);
  assert.equal(zone?.id, 'A01');
});

test('collision solver prevents walking through outer walls and furniture', () => {
  // Attempt to walk straight through the West exterior glass wall in A03 Meeting Room (x = -16.0, inner face -15.75)
  const clampedWest = resolveMovementWithCollision(
    -15.0,
    7.5,
    -5.0,
    0,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );
  assert.ok(clampedWest.x >= -15.45, `Expected x >= -15.45, got ${clampedWest.x}`);

  // Attempt to walk through the conference table in A03 Meeting Room (centered at -11.0, +7.5)
  const conferenceTableBox = OFFICE_MAP_DATA.colliders.find(
    (c) => c.id === 'col-prop-meeting-table',
  );
  assert.ok(conferenceTableBox, 'Conference table collider must exist');

  const blockedByTable = resolveMovementWithCollision(
    -11.0,
    5.5,
    0,
    2.5,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );
  assert.equal(
    circleIntersectsAABB(
      blockedByTable.x,
      blockedByTable.z,
      PLAYER_RADIUS - 0.01,
      conferenceTableBox,
    ),
    false,
    'Player should not clip into conference table',
  );
});

test('every chair has a valid, collision-free stand-up position', () => {
  assert.ok(OFFICE_MAP_DATA.chairs.length >= 70, 'Scaled 60-person office must have >= 70 seats');

  for (const chair of OFFICE_MAP_DATA.chairs) {
    const standPos = computeSafeStandPosition(chair, OFFICE_MAP_DATA);
    assert.ok(
      standPos.x > -OFFICE_MAP_DATA.halfWidth && standPos.x < OFFICE_MAP_DATA.halfWidth,
      `Stand pos X out of bounds for ${chair.id}`,
    );
    assert.ok(
      standPos.z > -OFFICE_MAP_DATA.halfDepth && standPos.z < OFFICE_MAP_DATA.halfDepth,
      `Stand pos Z out of bounds for ${chair.id}`,
    );
    assert.equal(
      isPointBlocked(standPos.x, standPos.z, PLAYER_RADIUS - 0.02, OFFICE_MAP_DATA),
      false,
      `Stand pos blocked for ${chair.id} at (${standPos.x.toFixed(2)}, ${standPos.z.toFixed(2)})`,
    );
  }
});

test('chair proximity finds nearest unoccupied chair and respects occupancy', () => {
  const targetChair = OFFICE_MAP_DATA.chairs[0];
  const emptyOccupied = new Set<string>();

  const found = findNearestAvailableChair(
    targetChair.x + 0.3,
    targetChair.z + 0.3,
    OFFICE_MAP_DATA.chairs,
    emptyOccupied,
    null,
  );
  assert.equal(found?.id, targetChair.id);

  // If occupied by someone else, it should not be returned
  const busyOccupied = new Set<string>([targetChair.id]);
  const skipped = findNearestAvailableChair(
    targetChair.x,
    targetChair.z,
    OFFICE_MAP_DATA.chairs,
    busyOccupied,
    null,
  );
  assert.notEqual(skipped?.id, targetChair.id);
});

test('chat sanitizer trims whitespace and enforces 140-character limit', () => {
  assert.equal(sanitizeChatMessage('   Xin   chào   '), 'Xin chào');
  assert.equal(sanitizeChatMessage('   '), '');
  const longInput = 'a'.repeat(200);
  assert.equal(sanitizeChatMessage(longInput).length, 140);
});

test('Local multiplayer manages local session, chair occupancy, and chat', async () => {
  const adapter = createLocalOfficeNetwork();
  let lastChatText = '';
  let occupiedSnapshot: Record<string, string> = {};

  await adapter.connect(
    {
      playerId: 'local-player',
      nickname: 'Minh Tuấn',
      avatarPresetId: 'minh',
      clothingColorId: 'sky',
      spawnX: OFFICE_MAP_DATA.spawnPoint.x,
      spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
      spawnYaw: OFFICE_MAP_DATA.spawnPoint.rotationY,
    },
    {
      onChatMessage: (m) => {
        lastChatText = m.text;
      },
      onChairOccupancyChange: (occ) => {
        occupiedSnapshot = occ;
      },
    },
  );

  assert.equal(adapter.getOnlineCount(), 1);
  assert.equal(adapter.requestSitChair('chair-p1-n-0'), true);
  assert.equal(occupiedSnapshot['chair-p1-n-0'], 'local-player');

  adapter.releaseChair('chair-p1-n-0');
  assert.equal(occupiedSnapshot['chair-p1-n-0'], undefined);

  const msg = adapter.sendChatMessage('Họp nhóm lúc 10h nhé!');
  assert.ok(msg);
  assert.equal(lastChatText, 'Họp nhóm lúc 10h nhé!');
});

test('camera mode cycles in exact order: isometric -> thirdPerson -> firstPerson -> isometric', () => {
  assert.equal(getNextCameraMode('isometric'), 'thirdPerson');
  assert.equal(getNextCameraMode('thirdPerson'), 'firstPerson');
  assert.equal(getNextCameraMode('firstPerson'), 'isometric');
});

test('orthographic and perspective matched framing math are exact inverses', () => {
  const viewportHeight = 900;
  const orthoZoom = 38;
  const fov = 52;
  const dist = computeMatchedPerspectiveDistance(orthoZoom, viewportHeight, fov);
  const roundTripZoom = computeMatchedOrthoZoom(dist, viewportHeight, fov);

  assert.ok(dist > 10 && dist < 45, `Expected realistic distance, got ${dist}`);
  assert.ok(Math.abs(roundTripZoom - orthoZoom) < 1e-6);
});

test('camera-relative WASD follows rotated camera orientation and normalizes diagonals', () => {
  // Camera facing North (0, -1): W = North (0, -1), D = East (+1, 0)
  const northFwd = computeCameraRelativeMoveVector(
    { forward: true, backward: false, left: false, right: false },
    0,
    -1,
  );
  assert.ok(Math.abs(northFwd.dx) < 1e-6 && northFwd.dz < -0.99);

  const northRight = computeCameraRelativeMoveVector(
    { forward: false, backward: false, left: false, right: true },
    0,
    -1,
  );
  assert.ok(northRight.dx > 0.99 && Math.abs(northRight.dz) < 1e-6);

  // Rotate camera 90 degrees right to face East (+1, 0): W = East (+1, 0), D = South (0, +1)
  const eastBasis = projectCameraBasisToXZ(1, 0);
  const eastFwd = computeCameraRelativeMoveVector(
    { forward: true, backward: false, left: false, right: false },
    eastBasis.forwardX,
    eastBasis.forwardZ,
  );
  assert.ok(eastFwd.dx > 0.99 && Math.abs(eastFwd.dz) < 1e-6);

  const eastDiag = computeCameraRelativeMoveVector(
    { forward: true, backward: false, left: false, right: true },
    eastBasis.forwardX,
    eastBasis.forwardZ,
  );
  assert.ok(Math.abs(Math.hypot(eastDiag.dx, eastDiag.dz) - 1) < 1e-6);
  assert.ok(eastDiag.dx > 0.7 && eastDiag.dz > 0.7);
});

test('wall sliding preserves tangential movement when walking diagonally into a wall', () => {
  // Standing near West glazed wall in Meeting Room (x = -15.75 inner face), radius 0.34 -> safe x >= -15.41
  const startX = -15.1;
  const startZ = 8.0;
  const slid = resolveMovementWithCollision(
    startX,
    startZ,
    -1.2,
    -1.2,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );

  assert.ok(slid.x >= -15.45, `Must not penetrate West wall, got x=${slid.x}`);
  assert.ok(
    slid.z < startZ - 0.95,
    `Must slide freely along wall on Z axis, start=${startZ}, got z=${slid.z}`,
  );
});

test('third-person multi-ray camera collision pulls camera in front of solid walls', () => {
  const obstacles = buildCameraObstacleBoxes(OFFICE_MAP_DATA);
  assert.ok(obstacles.length > 0, 'Should collect solid wall & large furniture boxes');

  // Target inside Meeting Room near West wall (x = -14.5, y = 1.32, z = 7.5),
  // desired camera behind West wall at x = -19.0 (through wall at x = -15.875)
  const blocked = resolveThirdPersonCameraDistance(
    -14.5,
    1.32,
    7.5,
    -19.0,
    2.4,
    7.5,
    obstacles,
  );
  assert.equal(blocked.obstructed, true);
  assert.ok(
    blocked.distance < 1.35,
    `Camera should pull safely inside West wall, got dist=${blocked.distance}`,
  );

  // Open sightline along the clear 2.0m Central Spine Corridor (x = -5.0) should NOT be obstructed
  const clear = resolveThirdPersonCameraDistance(
    -5.0,
    1.32,
    -3.0,
    -5.0,
    2.4,
    2.0,
    obstacles,
  );
  assert.equal(clear.obstructed, false);
});

// =============================================================================
// Office capacity and spatial integrity
// =============================================================================

test('Office enforces 32m x 24m (768m²) footprint, exact 50 A02 desks, and 81 total seats', () => {
  assert.equal(OFFICE_MAP_DATA.width, 32.0);
  assert.equal(OFFICE_MAP_DATA.depth, 24.0);
  assert.equal(OFFICE_CAPACITY_SUMMARY.totalAreaSqM, 768);

  // Exact 50 dedicated desks & 50 workstation chairs in A02 Open Workspace
  const a02Desks = OFFICE_MAP_DATA.desks.filter((d) => d.zoneId === 'A02');
  const a02Chairs = OFFICE_MAP_DATA.chairs.filter((c) => c.zoneId === 'A02');
  assert.equal(a02Desks.length, 50, 'A02 must have exactly 50 dedicated desks');
  assert.equal(a02Chairs.length, 50, 'A02 must have exactly 50 workstation chairs');
  assert.equal(OFFICE_CAPACITY_SUMMARY.a02DeskCount, 50);
  assert.equal(OFFICE_CAPACITY_SUMMARY.a02ChairCount, 50);

  // Total seats across A01..A06 = 81 (>= 70 and within ~75–82 capacity target)
  assert.equal(OFFICE_MAP_DATA.chairs.length, 81);
  assert.ok(OFFICE_MAP_DATA.chairs.length >= 70);
  assert.equal(OFFICE_CAPACITY_SUMMARY.seatsByZone.A01, 3);
  assert.equal(OFFICE_CAPACITY_SUMMARY.seatsByZone.A02, 50);
  assert.equal(OFFICE_CAPACITY_SUMMARY.seatsByZone.A03, 12);
  assert.equal(OFFICE_CAPACITY_SUMMARY.seatsByZone.A04, 8);
  assert.equal(OFFICE_CAPACITY_SUMMARY.seatsByZone.A05, 4);
  assert.equal(OFFICE_CAPACITY_SUMMARY.seatsByZone.A06, 4);

  // Non-overlapping zone area partition + Central Spine = 768 m² exactly
  let zoneAreaSum = 0;
  for (let i = 0; i < OFFICE_MAP_DATA.zones.length; i += 1) {
    const a = OFFICE_MAP_DATA.zones[i];
    zoneAreaSum += (a.maxX - a.minX) * (a.maxZ - a.minZ);
    for (let j = i + 1; j < OFFICE_MAP_DATA.zones.length; j += 1) {
      const b = OFFICE_MAP_DATA.zones[j];
      const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
      assert.ok(
        overlapX <= 1e-6 || overlapZ <= 1e-6,
        `Zones ${a.id} and ${b.id} must not overlap`,
      );
    }
  }
  const spineArea =
    (CENTRAL_SPINE_CORRIDOR.maxX - CENTRAL_SPINE_CORRIDOR.minX) *
    (CENTRAL_SPINE_CORRIDOR.maxZ - CENTRAL_SPINE_CORRIDOR.minZ);
  assert.equal(CENTRAL_SPINE_CORRIDOR.width, 2.0);
  assert.equal(zoneAreaSum + spineArea, 768);

  // Ergonomic aisle checks: desk-to-desk aisle >= 2.25m, chair-back aisle >= 2.0m
  const deskToDeskAisle = WORKSPACE_POD_SPEC.rowPitchZ - WORKSPACE_POD_SPEC.podDepth;
  assert.ok(
    deskToDeskAisle >= 2.25,
    `Expected desk-to-desk aisle >= 2.25m, got ${deskToDeskAisle}`,
  );
  assert.ok(WORKSPACE_POD_SPEC.colGapX >= 2.0, 'Pod column cross-aisle must be >= 2.0m');
});

test('Every wall, desk, chair, prop, and zone anchor aligns cleanly to the 0.125m voxel grid and stays in bounds', () => {
  const halfW = OFFICE_MAP_DATA.halfWidth;
  const halfD = OFFICE_MAP_DATA.halfDepth;

  for (const wall of OFFICE_MAP_DATA.walls) {
    assert.ok(isAlignedToGrid(wall.x, VOXEL_SIZE / 2), `Wall ${wall.id} X misaligned: ${wall.x}`);
    assert.ok(isAlignedToGrid(wall.z, VOXEL_SIZE / 2), `Wall ${wall.id} Z misaligned: ${wall.z}`);
    assert.ok(wall.x - wall.width / 2 >= -halfW - 1e-6 && wall.x + wall.width / 2 <= halfW + 1e-6);
    assert.ok(wall.z - wall.depth / 2 >= -halfD - 1e-6 && wall.z + wall.depth / 2 <= halfD + 1e-6);
  }

  for (const desk of OFFICE_MAP_DATA.desks) {
    assert.ok(isAlignedToGrid(desk.x, VOXEL_SIZE / 2), `Desk ${desk.id} X misaligned: ${desk.x}`);
    assert.ok(isAlignedToGrid(desk.z, VOXEL_SIZE / 2), `Desk ${desk.id} Z misaligned: ${desk.z}`);
    assert.ok(isAlignedToGrid(desk.width, VOXEL_SIZE), `Desk ${desk.id} width misaligned`);
    assert.ok(isAlignedToGrid(desk.depth, VOXEL_SIZE), `Desk ${desk.id} depth misaligned`);
  }

  for (const chair of OFFICE_MAP_DATA.chairs) {
    assert.ok(
      isAlignedToGrid(chair.x, VOXEL_SIZE / 2),
      `Chair ${chair.id} X misaligned: ${chair.x}`,
    );
    assert.ok(
      isAlignedToGrid(chair.z, VOXEL_SIZE / 2),
      `Chair ${chair.id} Z misaligned: ${chair.z}`,
    );
    assert.ok(chair.x > -halfW && chair.x < halfW);
    assert.ok(chair.z > -halfD && chair.z < halfD);
  }

  for (const prop of OFFICE_MAP_DATA.props) {
    assert.ok(isAlignedToGrid(prop.x, VOXEL_SIZE / 2), `Prop ${prop.id} X misaligned: ${prop.x}`);
    assert.ok(isAlignedToGrid(prop.z, VOXEL_SIZE / 2), `Prop ${prop.id} Z misaligned: ${prop.z}`);
  }

  // Zero AABB overlap between any two solid desks or collidable furniture props
  const furnitureBoxes = OFFICE_MAP_DATA.colliders.filter(
    (c) => c.id.startsWith('col-desk-') || c.id.startsWith('col-prop-'),
  );
  for (let i = 0; i < furnitureBoxes.length; i += 1) {
    const a = furnitureBoxes[i];
    for (let j = i + 1; j < furnitureBoxes.length; j += 1) {
      const b = furnitureBoxes[j];
      const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      const oz = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
      assert.ok(
        ox <= 1e-4 || oz <= 1e-4,
        `Solid furniture overlap detected between ${a.id} and ${b.id} (${ox.toFixed(3)}m x ${oz.toFixed(3)}m)`,
      );
    }
  }
});

test('All 6 zone anchors are connected pairwise via collision-free A* routes', () => {
  const a01 = OFFICE_MAP_DATA.zoneAnchors.find((a) => a.zoneId === 'A01')!;
  const targetZones: ZoneId[] = ['A02', 'A03', 'A04', 'A05', 'A06'];

  for (const zId of targetZones) {
    const anchor = OFFICE_MAP_DATA.zoneAnchors.find((a) => a.zoneId === zId)!;
    const path = findWalkablePath(a01.x, a01.z, anchor.x, anchor.z, OFFICE_MAP_DATA);
    assert.ok(path.length > 0, `A* must find a walkable route from A01 to ${zId}`);
    for (const wp of path) {
      assert.equal(
        isPointBlocked(wp.x, wp.z, PLAYER_RADIUS - 0.02, OFFICE_MAP_DATA),
        false,
        `Route A01->${zId} waypoint (${wp.x.toFixed(2)}, ${wp.z.toFixed(2)}) intersects obstacle`,
      );
    }
  }
});

// =============================================================================
// 3. UPGRADE TEST SUITE — FEATURE CATEGORIES A THROUGH J
// =============================================================================

function createTestSlotStates(): Record<string, SnapSlotState> {
  const map: Record<string, SnapSlotState> = {};
  for (const s of OFFICE_MAP_DATA.snapSlots) {
    map[s.slotId] = {
      slotId: s.slotId,
      currentItem: s.initialItem,
      occupiedBy: s.initialItem ? 'office-default' : null,
    };
  }
  return map;
}

function createTestLampStates(): Record<string, { isOn: boolean; manuallyToggled: boolean }> {
  const map: Record<string, { isOn: boolean; manuallyToggled: boolean }> = {};
  for (const l of OFFICE_MAP_DATA.deskLamps) {
    map[l.id] = { isOn: l.defaultOn, manuallyToggled: false };
  }
  return map;
}

function buildResolverCtx(
  overrides: Partial<Parameters<typeof resolveContextualInteraction>[0]>,
): Parameters<typeof resolveContextualInteraction>[0] {
  return {
    playerX: OFFICE_MAP_DATA.spawnPoint.x,
    playerZ: OFFICE_MAP_DATA.spawnPoint.z,
    sittingChairId: null,
    heldItem: null,
    activeModal: null,
    chatOpen: false,
    inputFocused: false,
    lightingMode: 'day',
    occupiedChairIds: new Set<string>(),
    chairs: OFFICE_MAP_DATA.chairs,
    snapSlots: OFFICE_MAP_DATA.snapSlots,
    snapSlotStates: createTestSlotStates(),
    deskLamps: OFFICE_MAP_DATA.deskLamps,
    deskLampStates: createTestLampStates(),
    interactables: OFFICE_MAP_DATA.interactables,
    ...overrides,
  };
}

// --- Category A: E-key interaction priority ---
test('E-key resolver enforces modal/chat locks and safe undefined key normalization', () => {
  assert.equal(normalizeKeySafe(undefined), null);
  assert.equal(normalizeKeySafe('E'), 'e');

  const ann = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'announcement-board')!;
  const lockedByModal = resolveContextualInteraction(
    buildResolverCtx({
      playerX: ann.x - 0.5,
      playerZ: ann.z,
      activeModal: 'announcements',
    }),
  );
  assert.equal(lockedByModal, null);

  const lockedByChat = resolveContextualInteraction(
    buildResolverCtx({
      playerX: ann.x - 0.5,
      playerZ: ann.z,
      chatOpen: true,
    }),
  );
  assert.equal(lockedByChat, null);
});

test('E-key resolver prioritizes StandFromChair > Place > Pickup > Functional > Chair', () => {
  const p1LaptopSlot = OFFICE_MAP_DATA.snapSlots.find((s) => s.slotId === 'slot-a02-p1-laptop')!;
  const a03LaptopSlot = OFFICE_MAP_DATA.snapSlots.find(
    (s) => s.slotId === 'slot-a03-meeting-laptop',
  )!;
  const coffeeMachine = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'coffee-machine')!;
  const annBoard = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'announcement-board')!;
  const gomokuTable = OFFICE_MAP_DATA.interactables.find((i) => i.kind === 'gomoku-table')!;

  // Priority 2: Sitting always wins even near laptop slot
  const standRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: p1LaptopSlot.position.x,
      playerZ: p1LaptopSlot.position.z + 0.5,
      sittingChairId: 'chair-p1-s-2',
      heldItem: 'laptop',
      occupiedChairIds: new Set(['chair-p1-s-2']),
    }),
  );
  assert.equal(standRes?.type, 'StandFromChair');
  assert.equal(standRes?.hintVi, 'Nhấn E để đứng dậy');

  // Priority 3: Holding laptop near A03 meeting laptop slot -> PlaceLaptop
  const placeRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: a03LaptopSlot.position.x,
      playerZ: a03LaptopSlot.position.z - 0.9,
      heldItem: 'laptop',
    }),
  );
  assert.equal(placeRes?.type, 'PlaceLaptop');
  assert.equal(placeRes?.targetId, 'slot-a03-meeting-laptop');

  // Priority 4: Empty-handed near A02 laptop desk -> PickUpLaptop (beats chair sit)
  const pickupRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: p1LaptopSlot.position.x,
      playerZ: p1LaptopSlot.position.z + 0.65,
    }),
  );
  assert.equal(pickupRes?.type, 'PickUpLaptop');

  // Priority 4: Empty-handed near A04 coffee machine -> UseCoffeeMachine
  const coffeeRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: coffeeMachine.x,
      playerZ: coffeeMachine.z + 1.2,
    }),
  );
  assert.equal(coffeeRes?.type, 'UseCoffeeMachine');

  // Priority 5: Announcement board A01 & Gomoku table A06
  const annRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: annBoard.x - 1.0,
      playerZ: annBoard.z,
    }),
  );
  assert.equal(annRes?.type, 'OpenAnnouncementBoard');

  const gomokuRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: gomokuTable.x,
      playerZ: gomokuTable.z - 1.25,
    }),
  );
  assert.equal(gomokuRes?.type, 'OpenGomokuGame');
});

// --- Category B: Snap-to-slot items ---
test('Snap-to-slot pickup, validation, and placement work atomically without duplication', () => {
  const initial = createTestSlotStates();

  // Pick up laptop from A02 Pod 1 desk
  const pick = applySnapSlotPickup('slot-a02-p1-laptop', null, initial);
  assert.equal(pick.success, true);
  assert.equal(pick.nextHeldItem, 'laptop');
  assert.equal(pick.nextSlotStates['slot-a02-p1-laptop'].currentItem, null);

  // Reject placing laptop into coffee-only slot
  const coffeeOnlySlot = OFFICE_MAP_DATA.snapSlots.find(
    (s) => s.slotId === 'slot-a03-meeting-coffee',
  )!;
  assert.equal(
    canPlaceItemInSlot(coffeeOnlySlot, pick.nextSlotStates['slot-a03-meeting-coffee'], 'laptop'),
    false,
  );
  const badPlace = applySnapSlotPlacement(
    'slot-a03-meeting-coffee',
    'laptop',
    'local-player',
    OFFICE_MAP_DATA.snapSlots,
    pick.nextSlotStates,
  );
  assert.equal(badPlace.success, false);
  assert.equal(badPlace.nextHeldItem, 'laptop');

  // Place laptop into valid empty A03 meeting laptop slot
  const goodPlace = applySnapSlotPlacement(
    'slot-a03-meeting-laptop',
    'laptop',
    'local-player',
    OFFICE_MAP_DATA.snapSlots,
    pick.nextSlotStates,
  );
  assert.equal(goodPlace.success, true);
  assert.equal(goodPlace.nextHeldItem, null);
  assert.equal(goodPlace.nextSlotStates['slot-a03-meeting-laptop'].currentItem, 'laptop');

  // Reject placing another laptop into now-occupied slot
  const dupPlace = applySnapSlotPlacement(
    'slot-a03-meeting-laptop',
    'laptop',
    'local-player',
    OFFICE_MAP_DATA.snapSlots,
    goodPlace.nextSlotStates,
  );
  assert.equal(dupPlace.success, false);
});

// --- Category C: Lighting & Smart Ceiling ---
test('Ceiling visibility toggles by camera mode and 3 lighting presets behave distinctly', () => {
  assert.equal(isCeilingVisibleForCameraMode('isometric'), false);
  assert.equal(isCeilingVisibleForCameraMode('thirdPerson'), true);
  assert.equal(isCeilingVisibleForCameraMode('firstPerson'), true);

  assert.notEqual(LIGHTING_PRESETS.day.backgroundColor, LIGHTING_PRESETS.overtime.backgroundColor);
  assert.notEqual(LIGHTING_PRESETS.sunset.keyColor, LIGHTING_PRESETS.day.keyColor);
  assert.ok(
    LIGHTING_PRESETS.overtime.ceilingLightEmissiveIntensity >
      LIGHTING_PRESETS.day.ceilingLightEmissiveIntensity,
    'Overtime ceiling LEDs should glow brighter than daytime',
  );

  // Desk lamp auto-illuminates in Overtime unless manually toggled off
  assert.equal(isDeskLampIlluminated(false, 'overtime', false), true);
  assert.equal(isDeskLampIlluminated(false, 'overtime', true), false);
  assert.equal(isDeskLampIlluminated(true, 'day', true), true);

  // Monitor glows actively when worker is seated OR softly lit during Overtime mode
  assert.equal(isMonitorActivelyGlowing(true, 'day'), true);
  assert.equal(isMonitorActivelyGlowing(false, 'day'), false);
  assert.equal(isMonitorActivelyGlowing(false, 'overtime'), true);
});

// --- Category D: Bounded chair micro-animation & workstation typing ---
test('Chair micro-animations remain strictly bounded and workstation typing detection is accurate', () => {
  const occupiedOffset = computeChairAnimationOffset(true, 1.5, 0.5);
  assert.ok(Math.abs(occupiedOffset.localBackSlide) <= 0.08 + 1e-6);
  assert.ok(Math.abs(occupiedOffset.localYawOffset) <= (8 * Math.PI) / 180 + 1e-6);

  const emptyOffset = computeChairAnimationOffset(false, 1.5, 0.5);
  assert.equal(emptyOffset.localBackSlide, 0);
  assert.equal(emptyOffset.localYawOffset, 0);

  const wsChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === 'chair-p1-n-0')!;
  const cafeChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === 'chair-cafe-1')!;
  const slots = createTestSlotStates();
  assert.equal(isWorkstationChair(wsChair, slots), true);
  assert.equal(isWorkstationChair(cafeChair, slots), false);
});

// --- Category E: Profile & Working Status ---
test('All 4 working statuses have distinct colors and adapter syncs profile changes', async () => {
  assert.equal(WORKING_STATUSES.length, 4);
  const colors = new Set(WORKING_STATUSES.map((s) => s.color));
  assert.equal(colors.size, 4, 'Each working status must have a distinct color');

  const adapter = createLocalOfficeNetwork({ supportsDemoNPCs: false });
  await adapter.connect({
    playerId: 'test-lan',
    nickname: 'Lan',
    avatarPresetId: 'designer',
    clothingColorId: 'sage',
    spawnX: OFFICE_MAP_DATA.spawnPoint.x,
    spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
    spawnYaw: 0,
    workingStatus: 'available',
    hasGlasses: false,
    hasHeadphones: false,
  });

  adapter.updateLocalProfile({
    workingStatus: 'focus',
    hasGlasses: true,
    hasHeadphones: true,
    clothingColorId: 'navy',
  });
  assert.equal(adapter.getOnlineCount(), 1);
});

// --- Category F: Quick Zone Navigation & Map Validation ---
test('All 6 zone anchors are collision-free inside their zones and scaled office map passes validation', () => {
  assert.equal(OFFICE_MAP_DATA.zoneAnchors.length, 6);
  for (const anchor of OFFICE_MAP_DATA.zoneAnchors) {
    assert.equal(
      isPointBlocked(anchor.x, anchor.z, PLAYER_RADIUS, OFFICE_MAP_DATA),
      false,
      `Zone anchor ${anchor.zoneId} must be collision-free`,
    );
    const zone = findZoneAtPosition(anchor.x, anchor.z, OFFICE_MAP_DATA.zones);
    assert.equal(zone?.id, anchor.zoneId, `Anchor ${anchor.zoneId} must be inside its zone`);
  }

  const report = validateOfficeMapData(OFFICE_MAP_DATA);
  assert.equal(report.valid, true, `Map validation failed: ${report.issues.join('; ')}`);
});

// --- Category G: NPC System & supportsDemoNPCs flag ---
test('Demo NPCs spawn only when supportsDemoNPCs=true, respect chair reservations, and stay in bounds', async () => {
  const realLikeAdapter = createLocalOfficeNetwork({ supportsDemoNPCs: false });
  await realLikeAdapter.connect({
    playerId: 'test-real',
    nickname: 'Tester',
    avatarPresetId: 'coder',
    clothingColorId: 'navy',
    spawnX: OFFICE_MAP_DATA.spawnPoint.x,
    spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
    spawnYaw: 0,
  });
  assert.equal(realLikeAdapter.supportsDemoNPCs, false);
  assert.equal(realLikeAdapter.getRemotePlayers().length, 0);

  const demoAdapter = createLocalOfficeNetwork({ supportsDemoNPCs: true });
  await demoAdapter.connect({
    playerId: 'test-demo',
    nickname: 'Tester',
    avatarPresetId: 'coder',
    clothingColorId: 'navy',
    spawnX: OFFICE_MAP_DATA.spawnPoint.x,
    spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
    spawnYaw: 0,
  });
  assert.equal(demoAdapter.supportsDemoNPCs, true);
  const npcs = demoAdapter.getRemotePlayers();
  assert.equal(npcs.length, 4);
  assert.deepEqual(
    npcs.map((n) => n.nickname).sort(),
    ['An', 'Huy', 'Linh', 'Minh'],
  );

  // Local player cannot steal a chair occupied by an NPC (Minh sits on chair-p3-s-2)
  assert.equal(demoAdapter.requestSitChair('chair-p3-s-2'), false);
  // Advance simulation safely across full dwell + walking transitions
  for (let i = 0; i < 240; i += 1) {
    demoAdapter.tickSimulation(0.1);
  }
  for (const n of demoAdapter.getRemotePlayers()) {
    assert.ok(
      n.x >= -OFFICE_MAP_DATA.halfWidth && n.x <= OFFICE_MAP_DATA.halfWidth,
      `NPC ${n.nickname} X stayed in bounds`,
    );
    assert.ok(
      n.z >= -OFFICE_MAP_DATA.halfDepth && n.z <= OFFICE_MAP_DATA.halfDepth,
      `NPC ${n.nickname} Z stayed in bounds`,
    );
  }
});

// --- Category H: Character Approach & A* Navigation ---
test('A* pathfinding routes between A01 and A03 cleanly and finds safe approach spots', () => {
  const a01 = OFFICE_MAP_DATA.zoneAnchors.find((a) => a.zoneId === 'A01')!;
  const a03 = OFFICE_MAP_DATA.zoneAnchors.find((a) => a.zoneId === 'A03')!;

  const path = findWalkablePath(a01.x, a01.z, a03.x, a03.z, OFFICE_MAP_DATA);
  assert.ok(path.length > 0, 'Must compute a walkable route from A01 to A03');
  for (const wp of path) {
    assert.equal(
      isPointBlocked(wp.x, wp.z, PLAYER_RADIUS - 0.02, OFFICE_MAP_DATA),
      false,
      `Waypoint (${wp.x.toFixed(2)}, ${wp.z.toFixed(2)}) must not intersect colliders`,
    );
  }

  const approach = findSafeApproachPoint(13.75, 8.75, 12.0, 9.5, OFFICE_MAP_DATA);
  assert.ok(approach, 'Must find safe approach point near NPC An');
  assert.equal(isPointBlocked(approach.x, approach.z, PLAYER_RADIUS, OFFICE_MAP_DATA), false);
});

// --- Category I: Chat Filtering & Private A03 Meeting Channel ---
test('Chat enforces ~7m proximity filtering, private meeting:A03 isolation, channel labels, and deduplication', () => {
  assert.equal(getChannelForZone('A03'), 'meeting:A03');
  assert.equal(getChannelForZone('A01'), 'proximity');
  assert.equal(getChannelForZone(null), 'proximity');
  assert.equal(getChannelLabelVi('proximity'), 'Kênh: Gần bạn (7m)');
  assert.equal(getChannelLabelVi('meeting:A03'), 'Kênh: Phòng họp A03');

  // Near message within 7m delivers
  const nearMsg = {
    id: 'm-near',
    senderId: 'npc-an',
    senderName: 'An',
    text: 'Chào buổi sáng!',
    timestamp: 1000,
    channel: 'proximity' as const,
    senderX: 13.75,
    senderZ: 8.75,
  };
  assert.equal(
    shouldDeliverChatMessage(nearMsg, {
      playerId: 'local-player',
      x: 12.0,
      z: 9.5,
      zoneId: 'A01',
      activeChannel: 'proximity',
    }),
    true,
  );

  // Far message (> 7m) is filtered out
  const farMsg = {
    ...nearMsg,
    id: 'm-far',
    senderX: -12.0,
    senderZ: -9.0,
  };
  assert.ok(Math.hypot(-12.0 - 12.0, -9.0 - 9.5) > PROXIMITY_CHAT_RADIUS_M);
  assert.equal(
    shouldDeliverChatMessage(farMsg, {
      playerId: 'local-player',
      x: 12.0,
      z: 9.5,
      zoneId: 'A01',
      activeChannel: 'proximity',
    }),
    false,
  );

  // Meeting room message delivers inside A03 but NOT outside A03
  const meetingMsg = {
    id: 'm-a03',
    senderId: 'npc-huy',
    senderName: 'Huy',
    text: 'Bắt đầu họp Sprint 14 nhé',
    timestamp: 2000,
    channel: 'meeting:A03' as const,
    senderX: -11.0,
    senderZ: 8.625,
  };
  assert.equal(
    shouldDeliverChatMessage(meetingMsg, {
      playerId: 'local-player',
      x: -7.0,
      z: 6.5,
      zoneId: 'A03',
      activeChannel: 'meeting:A03',
    }),
    true,
  );
  assert.equal(
    shouldDeliverChatMessage(meetingMsg, {
      playerId: 'local-player',
      x: -9.5,
      z: -2.75,
      zoneId: 'A04',
      activeChannel: 'proximity',
    }),
    false,
  );

  // Deduplication prevents duplicate chat entries
  const list1 = appendUniqueChatMessage([], nearMsg);
  const list2 = appendUniqueChatMessage(list1, nearMsg);
  assert.equal(list2.length, 1);
});

// --- Category J: 9x9 Gomoku Engine & Tactical Bot ---
test('Gomoku detects 5-in-a-row in all 4 directions, draws, and prevents illegal overwrites', () => {
  const empty = createGomokuBoard();
  assert.equal(empty.length, GOMOKU_SIZE);
  assert.equal(isValidGomokuMove(empty, 4, 4), true);
  assert.equal(isValidGomokuMove(empty, -1, 0), false);
  assert.equal(isValidGomokuMove(empty, 9, 0), false);

  const afterMove = applyGomokuMove(empty, 4, 4, 1)!;
  assert.equal(applyGomokuMove(afterMove, 4, 4, 2), null, 'Cannot overwrite occupied cell');

  // Horizontal win
  let b = createGomokuBoard();
  for (let c = 1; c <= 5; c += 1) b[2][c] = 1;
  assert.equal(checkGomokuWinner(b)?.winner, 1);

  // Vertical win
  b = createGomokuBoard();
  for (let r = 3; r <= 7; r += 1) b[r][6] = 2;
  assert.equal(checkGomokuWinner(b)?.winner, 2);

  // Main diagonal win
  b = createGomokuBoard();
  for (let k = 0; k < 5; k += 1) b[1 + k][1 + k] = 1;
  assert.equal(checkGomokuWinner(b)?.winner, 1);

  // Anti-diagonal win
  b = createGomokuBoard();
  for (let k = 0; k < 5; k += 1) b[1 + k][7 - k] = 2;
  assert.equal(checkGomokuWinner(b)?.winner, 2);

  // Draw board (shifted 2-cell pairs so max consecutive run in every direction is <= 3)
  const drawBoard = createGomokuBoard();
  const rowPatterns: ReadonlyArray<ReadonlyArray<1 | 2>> = [
    [1, 1, 2, 2, 1, 1, 2, 2, 1],
    [2, 2, 1, 1, 2, 2, 1, 1, 2],
    [1, 2, 2, 1, 1, 2, 2, 1, 1],
    [2, 1, 1, 2, 2, 1, 1, 2, 2],
  ];
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    const pat = rowPatterns[r % rowPatterns.length];
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      drawBoard[r][c] = pat[c];
    }
  }
  assert.equal(checkGomokuWinner(drawBoard), null);
  assert.equal(isGomokuDraw(drawBoard), true);
});

test('Gomoku tactical heuristic bot takes immediate wins and blocks immediate threats', () => {
  // Immediate win for bot (4 O's in row 3, cols 2..5)
  const winThreat = createGomokuBoard();
  winThreat[3][2] = 2;
  winThreat[3][3] = 2;
  winThreat[3][4] = 2;
  winThreat[3][5] = 2;
  winThreat[0][0] = 1;
  const winMove = selectBotGomokuMove(winThreat, 2);
  assert.ok(winMove);
  const afterWin = applyGomokuMove(winThreat, winMove.row, winMove.col, 2)!;
  assert.equal(checkGomokuWinner(afterWin)?.winner, 2);

  // Immediate block against player (4 X's in col 4, rows 1..4)
  const blockThreat = createGomokuBoard();
  blockThreat[1][4] = 1;
  blockThreat[2][4] = 1;
  blockThreat[3][4] = 1;
  blockThreat[4][4] = 1;
  blockThreat[0][4] = 2; // top blocked, bottom (5, 4) is the only winning cell for player
  const blockMove = selectBotGomokuMove(blockThreat, 2);
  assert.deepEqual(blockMove, { row: 5, col: 4 });
});

// =============================================================================
// Office systems and integration tests
// =============================================================================

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
}

// Economy, persistence, voxel assets, and graphics quality
test('Catalog has 45+ Vietnamese items and Voxel Asset Factory builds valid finite boxes for all models & accessories', () => {
  assert.ok(ITEM_CATALOG.length >= 45, `Expected >= 45 catalog items, got ${ITEM_CATALOG.length}`);
  assert.equal(ALL_VOXEL_BASE_MODELS.length, 20);

  for (const item of ITEM_CATALOG) {
    assert.ok(item.nameVi.length > 0, `Item ${item.id} must have Vietnamese name`);
    assert.ok(Number.isInteger(item.price) && item.price >= 0, `Item ${item.id} price must be non-negative int`);
    const boxes = getVoxelAssetBoxes(item);
    assert.ok(boxes.length > 0, `Item ${item.id} (${item.baseModel}) must generate >= 1 voxel box`);
    for (const b of boxes) {
      for (const v of [...b.pos, ...b.scale]) {
        assert.ok(Number.isFinite(v), `Non-finite box coordinate in ${item.id}`);
      }
      assert.ok(b.scale[0] > 0 && b.scale[1] > 0 && b.scale[2] > 0);
    }
  }

  const accStyles = ['bow', 'sunglasses', 'party_hat', 'scarf', 'bell'] as const;
  for (const style of accStyles) {
    const accBoxes = buildPetAccessoryBoxes(
      style,
      { primary: '#ef4444', secondary: '#ffffff', accent: '#facc15' },
      'pet_corgi',
    );
    assert.ok(accBoxes.length > 0, `Accessory ${style} must generate voxel boxes`);
  }

  assert.deepEqual(GRAPHICS_QUALITY_ORDER, ['low', 'medium', 'high']);
  for (const q of GRAPHICS_QUALITY_ORDER) {
    assert.equal(isValidGraphicsQuality(q), true);
    const preset = getGraphicsPreset(q);
    assert.equal(preset.id, q);
    const dprMax = Array.isArray(preset.dpr) ? preset.dpr[1] : preset.dpr;
    assert.ok(dprMax > 0);
    assert.ok(GRAPHICS_PRESETS[q].labelVi.length > 0);
  }
  assert.equal(isValidGraphicsQuality('ultra'), false);
});

test('Economy enforces integer wallet, duplicate non-consumable rejection, stackable gifts, cooldown, daily cap & date reset', () => {
  const t0 = Date.UTC(2026, 4, 10, 9, 0, 0);
  const profile = createDefaultPlayerProfile('tester-1', t0);
  assert.equal(profile.walletBalance, INITIAL_WALLET_COINS);

  // Purchase non-consumable decor item
  const applyPurchaseToProfile = (profile: ReturnType<typeof createDefaultPlayerProfile>, itemId: string, idempotencyKey: string, now: number) =>
    applyOfficeCommand(profile, createDefaultOfficeWorldState(false, now), {
      type: 'PURCHASE_ITEM', playerId: profile.playerId, clientTimestamp: now, idempotencyKey, payload: { itemId },
    }, now);
  const buy1 = applyPurchaseToProfile(profile, 'decor-bonsai-zen', 'idem-buy-1', t0);
  assert.equal(buy1.ok, true);
  assert.ok(Number.isInteger(buy1.profile.walletBalance) && buy1.profile.walletBalance >= 0);

  // Duplicate non-consumable purchase rejected
  const buyDup = applyPurchaseToProfile(buy1.profile, 'decor-bonsai-zen', 'idem-buy-dup', t0 + 100);
  assert.equal(buyDup.ok, false);
  assert.equal(buyDup.profile.walletBalance, buy1.profile.walletBalance);

  // Consumable gift item stacks cleanly
  const giftBuy1 = applyPurchaseToProfile(buy1.profile, 'gift-milk-tea', 'idem-gift-1', t0 + 200);
  assert.equal(giftBuy1.ok, true);
  const giftBuy2 = applyPurchaseToProfile(giftBuy1.profile, 'gift-milk-tea', 'idem-gift-2', t0 + 300);
  assert.equal(giftBuy2.ok, true);
  const bobaEntry = giftBuy2.profile.inventory.find((e) => e.itemId === 'gift-milk-tea');
  assert.equal(bobaEntry?.quantity, 2);

  // Anti-spam cooldown & daily cap clamping
  const proof = {
    gameId: 'gomoku' as const,
    score: 250,
    durationMs: 18_000,
    movesCount: 11,
    outcome: 'win' as const,
    clientTimestamp: t0,
  };
  const firstReward = evaluateGameReward(profile.dailyCaps, proof, t0, DEFAULT_GAME_COOLDOWN_MS);
  assert.equal(firstReward.grantedOc, 45);
  assert.equal(firstReward.blockedByCooldown, false);

  const capsAfterFirst = {
    dateKey: profile.dailyCaps.dateKey,
    gameCoinsEarned: 45,
    lastRewardAtByGame: { gomoku: t0 },
  };
  const duringCooldown = evaluateGameReward(capsAfterFirst, proof, t0 + 2000, DEFAULT_GAME_COOLDOWN_MS);
  assert.equal(duringCooldown.grantedOc, 0);
  assert.equal(duringCooldown.blockedByCooldown, true);

  // Near daily cap -> clamped to remaining
  const nearCap = {
    dateKey: profile.dailyCaps.dateKey,
    gameCoinsEarned: DAILY_GAME_COIN_CAP - 15,
    lastRewardAtByGame: {},
  };
  const clamped = evaluateGameReward(nearCap, proof, t0 + 20_000, DEFAULT_GAME_COOLDOWN_MS);
  assert.equal(clamped.grantedOc, 15);
  assert.equal(clamped.cappedByDailyLimit, true);

  // Next calendar day resets daily cap automatically
  const nextDay = t0 + 26 * 3600 * 1000;
  const resetCaps = normalizeDailyCaps(nearCap, nextDay);
  assert.equal(resetCaps.gameCoinsEarned, 0);
  assert.notEqual(resetCaps.dateKey, nearCap.dateKey);

  // Leaderboard keeps highest score per player sorted descending
  const lb1 = mergeLeaderboardScore([], 'p1', 'Minh', 120, t0);
  const lb2 = mergeLeaderboardScore(lb1, 'p2', 'An', 200, t0 + 100);
  const lb3 = mergeLeaderboardScore(lb2, 'p1', 'Minh', 90, t0 + 200);
  assert.equal(lb3[0].playerId, 'p2');
  assert.equal(lb3[1].score, 120);
});

test('LocalPersistenceAdapter enforces idempotency deduplication and persists round-trip reloads', async () => {
  const mem = createMemoryStorage();
  const adapter1 = createLocalOfficePersistence({ supportsDemoNPCs: true, storage: mem });
  const initial = await adapter1.loadPlayerProfile('local-player');
  assert.equal(initial.walletBalance, INITIAL_WALLET_COINS);
  assert.equal(initial.schemaVersion, 1);

  const cmd = {
    idempotencyKey: 'purchase-idem-fixed-key',
    playerId: 'local-player',
    clientTimestamp: Date.now(),
    type: 'PURCHASE_ITEM' as const,
    payload: { itemId: 'pet-corgi-gold' },
  };

  const r1 = await adapter1.submitCommand(cmd);
  assert.equal(r1.ok, true);
  assert.equal(Boolean(r1.deduplicated), false);
  const balanceAfterFirst = r1.profile.walletBalance;
  assert.ok(balanceAfterFirst < INITIAL_WALLET_COINS);

  // Re-submitting exact same idempotencyKey must NOT deduct coins again
  const r2 = await adapter1.submitCommand(cmd);
  assert.equal(r2.ok, true);
  assert.equal(r2.deduplicated, true);
  assert.equal(r2.profile.walletBalance, balanceAfterFirst);

  // New adapter instance against same storage reloads persisted wallet & inventory
  const adapter2 = createLocalOfficePersistence({ supportsDemoNPCs: true, storage: mem });
  const reloaded = await adapter2.loadPlayerProfile('local-player');
  assert.equal(reloaded.walletBalance, balanceAfterFirst);
  assert.ok(reloaded.inventory.some((e) => e.itemId === 'pet-corgi-gold'));
  const savedCommit = mem.getItem('xbrain_office.world.commit');
  assert.ok(savedCommit);
  assert.equal(JSON.parse(savedCommit).players['local-player'].schemaVersion, SCHEMA_VERSION);
  assert.equal(reloaded.schemaVersion, SCHEMA_VERSION);

  await adapter1.saveOfficeWorldState({ ...r1.world, announcementMessage: 'Thông báo hôm nay' });
  adapter1.saveGraphicsQuality('high');
  const reloadedWorld = await adapter2.loadOfficeWorldState();
  assert.equal(reloadedWorld.schemaVersion, SCHEMA_VERSION);
  assert.equal(reloadedWorld.announcementMessage, 'Thông báo hôm nay');
  const savedWorldCommit = mem.getItem('xbrain_office.world.commit');
  assert.ok(savedWorldCommit);
  assert.equal(JSON.parse(savedWorldCommit).world.schemaVersion, SCHEMA_VERSION);
  assert.equal(adapter2.loadGraphicsQuality(), 'high');
  const savedGraphics = mem.getItem('xbrain_office.graphics');
  assert.ok(savedGraphics);
  assert.deepEqual(JSON.parse(savedGraphics), { schemaVersion: SCHEMA_VERSION, quality: 'high' });
});

test('LocalPersistenceAdapter carries saves forward when the brand changes', async () => {
  const playerId = 'employee-saved-player';
  const storage = createMemoryStorage();
  const previousProfileKey = `xbrain.virtual-office.profile.${playerId}`;
  const previousWorldKey = 'xbrain.virtual-office.world';
  const previousGraphicsKey = 'xbrain.virtual-office.graphics';
  const profile = { ...createDefaultPlayerProfile(playerId), walletBalance: 1_250 };
  const world = {
    ...createDefaultOfficeWorldState(false),
    announcementMessage: 'Chào mừng bạn đến với XBrain Virtual Office. Chúc mọi người một ngày làm việc hiệu quả!',
  };

  storage.setItem(previousProfileKey, JSON.stringify(profile));
  storage.setItem(previousWorldKey, JSON.stringify(world));
  storage.setItem(previousGraphicsKey, JSON.stringify({ schemaVersion: SCHEMA_VERSION, quality: 'high' }));

  const adapter = createLocalOfficePersistence({ supportsDemoNPCs: false, storage });
  assert.equal((await adapter.loadPlayerProfile(playerId)).walletBalance, 1_250);
  assert.equal(
    (await adapter.loadOfficeWorldState()).announcementMessage,
    'Chào mừng bạn đến với XBrain Office. Chúc mọi người một ngày làm việc hiệu quả!',
  );
  assert.equal(adapter.loadGraphicsQuality(), 'high');
  assert.equal(storage.getItem(previousProfileKey), null);
  assert.equal(storage.getItem(previousWorldKey), null);
  assert.equal(storage.getItem(previousGraphicsKey), null);
  assert.deepEqual(JSON.parse(storage.getItem(`xbrain_office.profile.${playerId}`) ?? 'null'), profile);
  assert.deepEqual(JSON.parse(storage.getItem('xbrain_office.graphics') ?? 'null'), {
    schemaVersion: SCHEMA_VERSION,
    quality: 'high',
  });

  const customWorld = { ...world, announcementMessage: 'Thông báo riêng của quản trị viên' };
  storage.removeItem('xbrain_office.world');
  storage.setItem(previousWorldKey, JSON.stringify(customWorld));
  assert.deepEqual(await adapter.loadOfficeWorldState(), customWorld);
  assert.deepEqual(JSON.parse(storage.getItem('xbrain_office.world') ?? 'null'), customWorld);
});

test('LocalPersistenceAdapter resets malformed, incomplete, and mismatched saves', async () => {
  const playerId = 'employee-saved-player';
  const profileKey = `xbrain_office.profile.${playerId}`;
  const worldKey = 'xbrain_office.world';
  const graphicsKey = 'xbrain_office.graphics';
  const profile = { ...createDefaultPlayerProfile(playerId), walletBalance: 1_000 };
  const world = { ...createDefaultOfficeWorldState(false), announcementMessage: 'Stored announcement' };
  const scenarios = [
    {
      name: 'malformed JSON',
      profile: '{bad',
      world: 'null',
      graphics: '{bad',
    },
    {
      name: 'mismatched schema',
      profile: JSON.stringify({ ...profile, schemaVersion: SCHEMA_VERSION + 1 }),
      world: JSON.stringify({ ...world, schemaVersion: SCHEMA_VERSION + 1 }),
      graphics: JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1, quality: 'high' }),
    },
    {
      name: 'missing required fields',
      profile: JSON.stringify({ ...profile, inventory: undefined }),
      world: JSON.stringify({ ...world, leaderboards: undefined }),
      graphics: JSON.stringify({ schemaVersion: SCHEMA_VERSION }),
    },
    {
      name: 'malformed nested fields',
      profile: JSON.stringify({ ...profile, inventory: [null] }),
      world: JSON.stringify({ ...world, leaderboards: { ...world.leaderboards, snake: null } }),
      graphics: JSON.stringify({ schemaVersion: SCHEMA_VERSION, quality: 'ultra' }),
    },
  ];

  for (const scenario of scenarios) {
    const storage = createMemoryStorage();
    storage.setItem(profileKey, scenario.profile);
    storage.setItem(worldKey, scenario.world);
    storage.setItem(graphicsKey, scenario.graphics);
    const adapter = createLocalOfficePersistence({ supportsDemoNPCs: false, storage });

    const loadedProfile = await adapter.loadPlayerProfile(playerId);
    assert.equal(loadedProfile.walletBalance, INITIAL_WALLET_COINS, scenario.name);
    assert.equal(loadedProfile.schemaVersion, SCHEMA_VERSION, scenario.name);
    const { assetGifts, marketListings, shopOffers, ...persistedProfile } = loadedProfile;
    assert.deepEqual([assetGifts, marketListings, shopOffers], [[], [], []], scenario.name);
    assert.deepEqual(JSON.parse(storage.getItem(profileKey) ?? 'null'), persistedProfile, scenario.name);

    const loadedWorld = await adapter.loadOfficeWorldState();
    assert.equal(loadedWorld.announcementMessage, createDefaultOfficeWorldState(false).announcementMessage, scenario.name);
    assert.equal(loadedWorld.schemaVersion, SCHEMA_VERSION, scenario.name);
    assert.deepEqual(JSON.parse(storage.getItem(worldKey) ?? 'null'), loadedWorld, scenario.name);
    assert.equal(adapter.loadGraphicsQuality(), DEFAULT_GRAPHICS_QUALITY, scenario.name);
  }
});

// Mini-games and A06 arcade stations
test('Snake handles growth, opposite-turn guard, and wall collision cleanly', () => {
  let s = createInitialSnakeState(10, 10, () => 0.0);
  const startHead = s.snake[0];
  // Place food directly in front of snake head
  s = { ...s, food: { x: startHead.x + 1, y: startHead.y } };
  // Opposite turn (left while moving right) must be ignored
  const ignored = queueSnakeDirection(s, 'left');
  assert.equal(ignored.queuedDirection, null);

  const ate = stepSnakeState(s, () => 0.5);
  assert.equal(ate.score, 10);
  assert.equal(ate.snake.length, s.snake.length + 1);
  assert.equal(ate.gameOver, false);

  // Run straight into east wall
  let cur = ate;
  for (let i = 0; i < 15 && !cur.gameOver; i += 1) {
    cur = stepSnakeState(cur, () => 0.5);
  }
  assert.equal(cur.gameOver, true);
});

test('Tetris supports movement, rotation, hard drop, and full line clearing', () => {
  let t = createInitialTetrisState(() => 0.35);
  const startX = t.current.x;
  t = moveTetrisPiece(t, -1, 0);
  assert.equal(t.current.x, startX - 1);
  t = rotateTetrisPiece(t);
  assert.ok(t.movesCount >= 2);
  t = tickTetrisGravity(t, () => 0.35);
  assert.ok(t.current.y >= 1);

  // Fill bottom row except 1 cell and drop a single-column piece / I-piece vertically
  const board = t.board.map((r) => [...r]);
  for (let c = 0; c < t.width; c += 1) {
    board[t.height - 1][c] = c === 4 ? null : 'J';
  }
  const rigged = {
    ...t,
    board,
    current: {
      kind: 'I' as const,
      x: 4,
      y: 0,
      matrix: [
        [1],
        [1],
        [1],
        [1],
      ],
    },
  };
  const dropped = hardDropTetrisPiece(rigged, () => 0.2);
  assert.equal(dropped.linesCleared, t.linesCleared + 1);
  assert.ok(dropped.score > rigged.score);
});

test('Memory Cards matches pairs, locks & resets mismatches, and detects completion', () => {
  let state = createInitialMemoryState(() => 0.42);
  assert.equal(state.cards.length, 16);

  // Find a mismatch pair
  const firstIdx = 0;
  const mismatchIdx = state.cards.findIndex((c, i) => i !== firstIdx && c.pairId !== state.cards[firstIdx].pairId);
  state = flipMemoryCard(state, firstIdx);
  state = flipMemoryCard(state, mismatchIdx);
  assert.equal(state.locked, true);
  assert.equal(state.matchesFound, 0);
  state = resolveMemoryMismatch(state);
  assert.equal(state.locked, false);
  assert.equal(state.cards[firstIdx].flipped, false);

  // Complete all 8 pairs cleanly
  const pairIds = Array.from(new Set(state.cards.map((c) => c.pairId)));
  for (const pid of pairIds) {
    const idxs: number[] = [];
    state.cards.forEach((c, i) => {
      if (c.pairId === pid) idxs.push(i);
    });
    state = flipMemoryCard(state, idxs[0]);
    state = flipMemoryCard(state, idxs[1]);
  }
  assert.equal(state.completed, true);
  assert.equal(state.matchesFound, 8);
  assert.ok(state.score >= 200);
});

test('A06 Arcade stations sit inside A06, never block walkways, and resolve via centralized E-key priority', () => {
  assert.equal(ARCADE_STATIONS.length, 3);
  const a06Zone = OFFICE_MAP_DATA.zones.find((z) => z.id === 'A06')!;
  for (const st of ARCADE_STATIONS) {
    assert.ok(st.x >= a06Zone.minX && st.x <= a06Zone.maxX, `Station ${st.id} X inside A06`);
    assert.ok(st.z >= a06Zone.minZ && st.z <= a06Zone.maxZ, `Station ${st.id} Z inside A06`);

    const resolved = resolveContextualInteraction(
      buildResolverCtx({
        playerX: st.x,
        playerZ: st.z - 0.9,
        arcadeStations: ARCADE_STATIONS,
      }),
    );
    assert.equal(resolved?.type, 'OpenArcadeStation');
    assert.equal(resolved?.targetId, st.gameId);
  }
});

// My Desk
test('My Desk enforces single A02 desk ownership, prevents double-claim, and keeps all 8 slots strictly inside desk surface', () => {
  const claimable = getClaimableA02Desks(OFFICE_MAP_DATA.desks);
  assert.equal(claimable.length, 50);

  const deskA = claimable[0];
  const deskB = claimable[1];

  // Validate all 8 slots strictly inside 1.25m x 0.75m surface and avoiding center monitor/snap area
  assert.equal(DESK_SLOT_DEFINITIONS.length, 8);
  for (const slot of DESK_SLOT_DEFINITIONS) {
    assert.ok(Math.abs(slot.localX) <= deskA.width / 2 - 0.08, `Slot ${slot.id} X inset safe`);
    assert.ok(Math.abs(slot.localZ) <= deskA.depth / 2 - 0.08, `Slot ${slot.id} Z inset safe`);
    const inCenterReserved = Math.abs(slot.localX) < 0.18 && slot.localZ > -0.1 && slot.localZ < 0.2;
    assert.equal(inCenterReserved, false, `Slot ${slot.id} must not overlap center monitor/snap zone`);

    const world = getDeskSlotWorldTransform(deskA, slot.id);
    assert.equal(world.y, DESK_SURFACE_Y);
    assert.ok(Number.isFinite(world.x) && Number.isFinite(world.z));
  }

  // Player 1 claims deskA
  const c1 = claimDeskInWorld({}, OFFICE_MAP_DATA.desks, 'p1', 'Minh', deskA.id, 1000);
  assert.equal(c1.ok, true);
  assert.equal(c1.claimedDeskId, deskA.id);

  // Player 2 cannot steal deskA
  const steal = claimDeskInWorld(c1.deskLayouts, OFFICE_MAP_DATA.desks, 'p2', 'An', deskA.id, 1100);
  assert.equal(steal.ok, false);

  // Update desk slots with owned decor item
  const slots = createEmptyDeskSlots();
  slots.slot_01 = 'decor-cactus-mini';
  slots.slot_04 = 'decor-lamp-warm-led';
  const updated = updateDeskSlotsInWorld(
    c1.deskLayouts,
    'p1',
    deskA.id,
    slots,
    new Set(['decor-cactus-mini', 'decor-lamp-warm-led']),
    1200,
    (itemId) => isItemDeskPlaceable(getCatalogItemById(itemId)),
  );
  assert.equal(updated.ok, true);
  assert.equal(updated.placedCount, 2);

  // Reject unowned item
  const unownedSlots = { ...slots, slot_02: 'decor-desk-globe' };
  const badUpdate = updateDeskSlotsInWorld(
    updated.deskLayouts,
    'p1',
    deskA.id,
    unownedSlots,
    new Set(['decor-cactus-mini', 'decor-lamp-warm-led']),
    1300,
    (itemId) => isItemDeskPlaceable(getCatalogItemById(itemId)),
  );
  assert.equal(badUpdate.ok, false);

  // Switching to deskB releases deskA and preserves carried slots
  const switched = claimDeskInWorld(updated.deskLayouts, OFFICE_MAP_DATA.desks, 'p1', 'Minh', deskB.id, 1400);
  assert.equal(switched.ok, true);
  assert.equal(switched.deskLayouts[deskA.id], undefined);
  assert.equal(switched.deskLayouts[deskB.id].slots.slot_01, 'decor-cactus-mini');

  // Releasing clears ownership
  const released = releaseDeskInWorld(switched.deskLayouts, 'p1', deskB.id);
  assert.equal(released.ok, true);
  assert.equal(released.deskLayouts[deskB.id], undefined);
});

// Office pets
test('Office Pet AI follows owner with collision avoidance, teleports on zone jumps, and rests when sitting or idle near claimed desk', () => {
  const spawn = OFFICE_MAP_DATA.spawnPoint;
  let pet = createInitialPetSimState(spawn.x, spawn.z, 0);

  // Walk owner forward along open Reception space
  for (let i = 0; i < 40; i += 1) {
    const ownerX = spawn.x - i * 0.05;
    pet = computeNextPetState(
      pet,
      { x: ownerX, z: spawn.z, yaw: -Math.PI / 2, isMoving: true, sitting: false, claimedDeskPos: null },
      OFFICE_MAP_DATA,
      0.05,
    );
    for (const box of OFFICE_MAP_DATA.colliders) {
      assert.equal(
        circleIntersectsAABB(pet.x, pet.z, PET_RADIUS - 0.02, box),
        false,
        `Pet clipped into collider ${box.id}`,
      );
    }
  }
  assert.equal(pet.behavior, 'follow');

  // Teleport catch-up when owner teleports to A04 Cafe
  const a04 = OFFICE_MAP_DATA.zoneAnchors.find((a) => a.zoneId === 'A04')!;
  pet = computeNextPetState(
    pet,
    { x: a04.x, z: a04.z, yaw: 0, isMoving: false, sitting: false, claimedDeskPos: null },
    OFFICE_MAP_DATA,
    0.05,
  );
  assert.ok(Math.hypot(pet.x - a04.x, pet.z - a04.z) < 2.5, 'Pet must snap near owner after zone teleport');

  // Owner sits -> pet transitions to rest
  const restingSit = computeNextPetState(
    pet,
    { x: a04.x, z: a04.z, yaw: 0, isMoving: false, sitting: true, claimedDeskPos: null },
    OFFICE_MAP_DATA,
    0.05,
  );
  assert.equal(restingSit.behavior, 'rest');

  // Owner idle near claimed desk >= PET_REST_IDLE_SECONDS -> pet enters rest
  let idlePet: PetSimState = { ...pet, idleTimerSec: 0, behavior: 'follow' };
  const steps = Math.ceil((PET_REST_IDLE_SECONDS + 0.5) / 0.1);
  for (let i = 0; i < steps; i += 1) {
    idlePet = computeNextPetState(
      idlePet,
      {
        x: a04.x,
        z: a04.z,
        yaw: 0,
        isMoving: false,
        sitting: false,
        claimedDeskPos: { x: a04.x + 0.8, z: a04.z },
      },
      OFFICE_MAP_DATA,
      0.1,
    );
  }
  assert.equal(idlePet.behavior, 'rest');
});

// Quests, achievements, seasons, gifts, and the community goal
test('Living Office daily hidden objects are 100% collision-free, quests/achievements/gifts/community goal work end-to-end', async () => {
  assert.equal(DAILY_QUEST_DEFINITIONS.length, 5);
  assert.equal(ACHIEVEMENT_DEFINITIONS.length, 8);
  assert.equal(SEASONAL_EVENTS.length, 4);

  // Verify every daily hidden object across multiple dates is collision-free in OFFICE_MAP_DATA
  for (const dateKey of ['2026-05-01', '2026-05-02', '2026-05-03']) {
    const spawns = getDailyHiddenObjects(dateKey);
    assert.equal(spawns.length, 5);
    for (const sp of spawns) {
      assert.equal(
        isPointBlocked(sp.x, sp.z, 0.28, OFFICE_MAP_DATA),
        false,
        `Hidden object ${sp.nameVi} (${sp.x}, ${sp.z}) collides with map obstacle`,
      );
    }
  }

  // Verify all seasonal events generate valid non-empty world props (except normal)
  assert.equal(getSeasonalWorldProps('normal').length, 0);
  for (const ev of ['tet', 'christmas', 'birthday'] as const) {
    assert.ok(getSeasonalWorldProps(ev).length >= 5, `Seasonal event ${ev} must spawn props`);
  }

  // End-to-end persistence test: collect hidden object + claim quest + claim achievement + send gift + NPC thank-you
  const mem = createMemoryStorage();
  const adapter = createLocalOfficePersistence({
    supportsDemoNPCs: true, storage: mem,
    position: () => ({ ...getDailyHiddenObjects(getLocalDateKey())[0], y: 0 }),
  });
  const init = await adapter.loadPlayerProfile('local-player');
  const todayObjects = getDailyHiddenObjects(init.collectedHiddenIdsDateKey);

  // Collect first hidden object -> +25 OC
  const col1 = await adapter.submitCommand({
    idempotencyKey: 'col-hidden-1',
    playerId: 'local-player',
    clientTimestamp: Date.now(),
    type: 'COLLECT_HIDDEN_OBJECT',
    payload: { hiddenId: todayObjects[0].id },
  });
  assert.equal(col1.ok, true);
  assert.equal(col1.coinsDelta, HIDDEN_OBJECT_REWARD_OC);
  assert.equal(col1.profile.walletBalance, INITIAL_WALLET_COINS + HIDDEN_OBJECT_REWARD_OC);

  // Double-collecting same hidden object rejected
  const colDup = await adapter.submitCommand({
    idempotencyKey: 'col-hidden-1-dup',
    playerId: 'local-player',
    clientTimestamp: Date.now(),
    type: 'COLLECT_HIDDEN_OBJECT',
    payload: { hiddenId: todayObjects[0].id },
  });
  assert.equal(colDup.ok, false);

  // Claim starter achievement ach_newcomer -> +30 OC
  const ach = await adapter.submitCommand({
    idempotencyKey: 'claim-ach-newcomer',
    playerId: 'local-player',
    clientTimestamp: Date.now(),
    type: 'CLAIM_ACHIEVEMENT',
    payload: { achievementId: 'ach_newcomer' },
  });
  assert.equal(ach.ok, true);
  assert.equal(ach.coinsDelta, 30);

  // Send starter gift (gift-iced-milk-coffee) to NPC An -> consumes gift without minting OC, completes friendly quest
  const giftRes = await adapter.submitCommand({
    idempotencyKey: 'send-gift-1',
    playerId: 'local-player',
    clientTimestamp: Date.now(),
    type: 'SEND_GIFT',
    payload: {
      recipientId: 'npc-an',
      recipientName: 'An',
      itemId: 'gift-iced-milk-coffee',
      senderName: 'Minh QA',
    },
  });
  assert.equal(giftRes.ok, true);
  assert.equal(giftRes.profile.stats.giftsSent, 1);
  assert.equal(giftRes.profile.quests.quest_friendly_colleague.progress, 1);

  // Claim completed daily quest -> +35 OC, single-claim guard rejects second attempt
  const qClaim = await adapter.submitCommand({
    idempotencyKey: 'claim-quest-friendly',
    playerId: 'local-player',
    clientTimestamp: Date.now(),
    type: 'CLAIM_QUEST',
    payload: { questId: 'quest_friendly_colleague' },
  });
  assert.equal(qClaim.ok, true);
  assert.equal(qClaim.coinsDelta, 35);

  const qDup = await adapter.submitCommand({
    idempotencyKey: 'claim-quest-friendly-2',
    playerId: 'local-player',
    clientTimestamp: Date.now(),
    type: 'CLAIM_QUEST',
    payload: { questId: 'quest_friendly_colleague' },
  });
  assert.equal(qDup.ok, false);

  // NPC gift thank-you line is Vietnamese & non-empty
  const thanks = getNpcGiftThankYouLine('An', 'gift-iced-milk-coffee', getCatalogItemById('gift-iced-milk-coffee'));
  assert.ok(thanks.includes('Cà phê') || thanks.includes('cảm ơn') || thanks.includes('Cảm ơn'));
});

// =============================================================================
// Camera math and audio guard
// =============================================================================

test('Pure zero-Three.js intersectRayAabb handles hits, misses, parallel rays, and behind-origin boxes accurately', () => {
  const wallBox = {
    min: { x: 4, y: 0, z: -2 },
    max: { x: 5, y: 3, z: 2 },
  };

  // Direct hit along +X from origin at y=1.5
  const hit = intersectRayAabb(0, 1.5, 0, 1, 0, 0, wallBox);
  assert.equal(hit, 4);

  // Miss pointing away along -X
  const behind = intersectRayAabb(0, 1.5, 0, -1, 0, 0, wallBox);
  assert.equal(behind, null);

  // Parallel ray outside Y bounds (y = 5 > 3)
  const missAbove = intersectRayAabb(0, 5, 0, 1, 0, 0, wallBox);
  assert.equal(missAbove, null);

  // Parallel ray aligned with Z axis inside X/Y slab
  const hitZ = intersectRayAabb(4.5, 1.0, -5, 0, 0, 1, wallBox);
  assert.equal(hitZ, 3);
});

test('Pure resolveThirdPersonCameraDistance pulls camera cleanly in front of obstacles and guards zero-length rays', () => {
  const obstacles = [
    {
      id: 'test-wall',
      box: {
        min: { x: 2.5, y: 0, z: -2 },
        max: { x: 3.0, y: 3, z: 2 },
      },
    },
  ];

  // Unobstructed ray along -X returns full desired distance (5m)
  const clear = resolveThirdPersonCameraDistance(0, 1.5, 0, -5, 1.5, 0, obstacles);
  assert.equal(clear.obstructed, false);
  assert.ok(Math.abs(clear.distance - 5) < 1e-6);

  // Obstructed ray along +X hits wall at 2.5m and pulls in by padding
  const blocked = resolveThirdPersonCameraDistance(0, 1.5, 0, 5, 1.5, 0, obstacles, 0.3, 0.75, 0.15);
  assert.equal(blocked.obstructed, true);
  assert.ok(blocked.distance <= 2.5 - 0.3 + 1e-6);
  assert.ok(blocked.distance >= 0.75);

  // Degenerate zero-length ray returns safe minimum distance without NaN
  const degenerate = resolveThirdPersonCameraDistance(1, 1.5, 1, 1, 1.5, 1, obstacles);
  assert.equal(degenerate.obstructed, false);
  assert.ok(Number.isFinite(degenerate.distance) && degenerate.distance > 0);
});

test('audioManager.unlockFromUserGesture stays silent without AudioContext when no active browser gesture exists', () => {
  // In headless Node (no window) it safely returns false without throwing
  assert.equal(audioManager.unlockFromUserGesture(), false);
  assert.equal(audioManager.isUnlocked(), false);
});

test('buildCameraObstacleBoxes produces finite non-degenerate Aabb3 boxes for full 32m x 24m office without Three.js', () => {
  const boxes = buildCameraObstacleBoxes(OFFICE_MAP_DATA);
  assert.ok(boxes.length > 10, 'Office must build wall, curved facade, and tall furniture obstacle boxes');
  for (const obs of boxes) {
    assert.ok(obs.box.min.x <= obs.box.max.x, `Invalid X range for ${obs.id}`);
    assert.ok(obs.box.min.y <= obs.box.max.y, `Invalid Y range for ${obs.id}`);
    assert.ok(obs.box.min.z <= obs.box.max.z, `Invalid Z range for ${obs.id}`);
    assert.ok(
      Number.isFinite(obs.box.min.x) &&
        Number.isFinite(obs.box.max.x) &&
        Number.isFinite(obs.box.min.y) &&
        Number.isFinite(obs.box.max.y) &&
        Number.isFinite(obs.box.min.z) &&
        Number.isFinite(obs.box.max.z),
      `Non-finite obstacle coordinates in ${obs.id}`,
    );
  }
});

// ============================================================================
// Corporate Cozy visuals and gameplay invariants
// ============================================================================

test('Corporate Cozy multi-shade palette has valid hex colors, exact brand hexes, and deterministic shade selection', () => {
  const allColors = collectAllPaletteColors();
  assert.ok(allColors.length >= 35, `Expected >= 35 palette colors, got ${allColors.length}`);
  for (const hex of allColors) {
    assert.equal(isValidHexColor(hex), true, `Invalid hex color in palette: ${hex}`);
  }

  // Exact Corporate Cozy brand identity hexes
  assert.equal(CORPORATE_COZY_PALETTE.brandOrange.base, '#DF7138');
  assert.equal(CORPORATE_COZY_PALETTE.warmOak.base, '#D8BB8E');
  assert.equal(CORPORATE_COZY_PALETTE.officeCarpet.base, '#626568');
  assert.equal(CORPORATE_COZY_PALETTE.industrialCeiling.base, '#252525');
  assert.equal(CORPORATE_COZY_PALETTE.ceilingPipes.mainRed, '#C83E37');
  assert.equal(CORPORATE_COZY_PALETTE.wallsAndMetals.offWhite, '#EDEAE4');

  // Deterministic hashing & shade picking
  assert.equal(hashStringDeterministic('desk-p1-n-0'), hashStringDeterministic('desk-p1-n-0'));
  const shades: readonly string[] = [
    CORPORATE_COZY_PALETTE.warmOak.light,
    CORPORATE_COZY_PALETTE.warmOak.base,
    CORPORATE_COZY_PALETTE.warmOak.grain,
  ];
  const s1 = pickDeterministicShade('plant-a01-se', shades);
  const s2 = pickDeterministicShade('plant-a01-se', shades);
  assert.equal(s1, s2);
  assert.ok(shades.includes(s1));
});

test('VoxelAssetFactory models & pet accessories produce grounded finite boxes with valid hex colors', () => {
  for (const model of ALL_VOXEL_BASE_MODELS) {
    const sampleItem = ITEM_CATALOG.find((item) => item.baseModel === model);
    if (!sampleItem) continue;
    const boxes = getVoxelAssetBoxes(sampleItem);
    assert.ok(boxes.length > 0, `Model ${model} must produce at least one voxel box`);

    for (const box of boxes) {
      assert.equal(isValidHexColor(box.color), true, `Invalid color ${box.color} in ${model}`);
      assert.ok(
        box.scale[0] > 0 && box.scale[1] > 0 && box.scale[2] > 0,
        `Non-positive scale in ${model}`,
      );
      assert.ok(
        box.pos.every(Number.isFinite) && box.scale.every(Number.isFinite),
        `Non-finite transform in ${model}`,
      );
      const bottomY = box.pos[1] - box.scale[1] / 2;
      assert.ok(bottomY >= -0.02, `Model ${model} sinks below floor/surface (bottomY=${bottomY})`);
    }
  }

  // Upgraded Office Pets have rich multi-part silhouettes (>= 14 voxel boxes)
  for (const petModel of ['pet_corgi', 'pet_cat', 'pet_shiba', 'pet_duck'] as const) {
    const petItem = ITEM_CATALOG.find((item) => item.baseModel === petModel);
    assert.ok(petItem, `Missing catalog entry for ${petModel}`);
    const boxes = getVoxelAssetBoxes(petItem);
    assert.ok(
      boxes.length >= 14,
      `Upgraded ${petModel} should have rich multi-shade detail (>= 14 boxes), got ${boxes.length}`,
    );

    const accBoxes = buildPetAccessoryBoxes('bow', petItem.palette, petModel);
    assert.ok(accBoxes.length > 0, `Pet accessory boxes missing for ${petModel}`);
  }
});

test('Six deterministic desk variants span all 50 A02 desks and strictly obey My Desk 8-slot, lamp & snap-slot priority', () => {
  const a02Desks = getClaimableA02Desks(OFFICE_MAP_DATA.desks);
  assert.equal(a02Desks.length, 50, 'Baseline must preserve exactly 50 A02 workstation desks');

  const variantMap1 = buildDeskVariantMap(a02Desks);
  const variantMap2 = buildDeskVariantMap(a02Desks);
  assert.deepEqual(variantMap1, variantMap2, 'Desk variant assignment must be 100% deterministic');

  const counts = new Map<string, number>();
  for (const v of ALL_DESK_VARIANTS) counts.set(v, 0);
  for (const desk of a02Desks) {
    const v = variantMap1[desk.id];
    assert.ok(DESK_VARIANT_META[v], `Unknown desk variant ${v}`);
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }

  for (const v of ALL_DESK_VARIANTS) {
    const count = counts.get(v) ?? 0;
    assert.ok(
      count >= 6 && count <= 12,
      `Desk variant '${v}' should be balanced across 50 desks (got ${count})`,
    );
  }

  // My Desk 8-slot override hides ONLY conflicting default pieces, keeping non-conflicting ones visible
  const minimalDeskId = a02Desks.find((d) => getDeskVariantForId(d.id) === 'minimal')!.id;
  const fullMinimal = resolveVisibleDefaultDeskProps(minimalDeskId, {});
  assert.equal(fullMinimal.length, 2, 'Unclaimed minimal desk renders both default pieces');

  const partialSlots = createEmptyDeskSlots();
  partialSlots.slot_01 = 'item-mini-cactus'; // conflicts with slim-lamp only, NOT single-notebook
  const partialMinimal = resolveVisibleDefaultDeskProps(minimalDeskId, {
    deskLayout: {
      deskId: minimalDeskId,
      ownerId: 'user-1',
      ownerName: 'Tester',
      version: 1,
      updatedAt: Date.now(),
      slots: partialSlots,
    },
  });
  assert.equal(partialMinimal.length, 1);
  assert.equal(partialMinimal[0].pieceKey, 'single-notebook');

  // Interactive desk lamp hides lamp-conflicting default piece; right snap-slot hides right-side piece
  const lampAndSnapFiltered = resolveVisibleDefaultDeskProps(minimalDeskId, {
    hasDeskLamp: true,
    hasRightSnapSlotItem: true,
  });
  assert.equal(lampAndSnapFiltered.length, 0);

  // Desk mat hides when interactive laptop occupies center snap-slot
  assert.ok(getDeskMatSpecForVariant('tech', false).length > 0);
  assert.equal(getDeskMatSpecForVariant('tech', true).length, 0);

  // Verify every default piece box stays within 1.25m × 0.75m desk surface bounds
  for (const desk of a02Desks) {
    const pieces = resolveVisibleDefaultDeskProps(desk.id, {});
    for (const p of pieces) {
      for (const box of p.boxes) {
        assert.ok(Math.abs(box.pos[0]) <= 0.6, `Prop X out of desk bounds on ${desk.id}`);
        assert.ok(Math.abs(box.pos[2]) <= 0.36, `Prop Z out of desk bounds on ${desk.id}`);
        assert.ok(box.pos[1] - box.scale[1] / 2 >= -0.005, `Prop sinks into desk on ${desk.id}`);
        assert.equal(isValidHexColor(box.color), true);
      }
    }
  }
});

test('Camera-aware visualLod and GraphicsQuality presets enforce hysteresis and never hide gameplay-critical objects', () => {
  // Ortho zoom transitions & hysteresis band
  assert.equal(resolveOrthoLodTier(52, 'mid'), 'near');
  assert.equal(resolveOrthoLodTier(44, 'near'), 'near', 'Hysteresis keeps near above nearExit (42)');
  assert.equal(resolveOrthoLodTier(40, 'near'), 'mid');
  assert.equal(resolveOrthoLodTier(27, 'mid'), 'mid', 'Hysteresis keeps mid above midExit (26)');
  assert.equal(resolveOrthoLodTier(24, 'mid'), 'far');
  assert.equal(resolveOrthoLodTier(28, 'far'), 'far', 'Hysteresis keeps far below midEnter (29)');
  assert.equal(resolveOrthoLodTier(31, 'far'), 'mid');
  assert.ok(ORTHO_LOD_THRESHOLDS.nearEnter > ORTHO_LOD_THRESHOLDS.nearExit);
  assert.ok(ORTHO_LOD_THRESHOLDS.midEnter > ORTHO_LOD_THRESHOLDS.midExit);

  // Perspective distance transitions & hysteresis band
  assert.equal(resolvePerspectiveLodTier(5.0, 'mid'), 'near');
  assert.equal(resolvePerspectiveLodTier(7.4, 'near'), 'near', 'Hysteresis keeps near below nearExit (7.8m)');
  assert.equal(resolvePerspectiveLodTier(9.0, 'near'), 'mid');
  assert.equal(resolvePerspectiveLodTier(18.0, 'mid'), 'far');
  assert.ok(PERSPECTIVE_LOD_THRESHOLDS.nearExit > PERSPECTIVE_LOD_THRESHOLDS.nearEnter);
  assert.ok(PERSPECTIVE_LOD_THRESHOLDS.midExit > PERSPECTIVE_LOD_THRESHOLDS.midEnter);

  // Unified camera mode resolver
  assert.equal(resolveCameraLodTier('firstPerson', 22, 12, 'far'), 'near');
  assert.equal(resolveCameraLodTier('isometric', 50, 9, 'mid'), 'near');
  assert.equal(resolveCameraLodTier('thirdPerson', 50, 5.4, 'mid'), 'near');

  // Graphics quality preset fields
  const lowCfg = getGraphicsPreset('low');
  const medCfg = getGraphicsPreset('medium');
  const highCfg = getGraphicsPreset('high');
  assert.equal(lowCfg.contactShadowsEnabled, false);
  assert.equal(lowCfg.microDetailsVisible, false);
  assert.equal(medCfg.contactShadowsEnabled, true);
  assert.equal(medCfg.microDetailsVisible, true);
  assert.equal(highCfg.decorativeDetailRatio, 1.0);
  assert.ok(lowCfg.decorativeDetailRatio < medCfg.decorativeDetailRatio);
  assert.ok(medCfg.decorativeDetailRatio < highCfg.decorativeDetailRatio);

  // Micro details visibility by quality & LOD
  assert.equal(areMicroDetailsVisible('low', 'near'), false);
  assert.equal(areMicroDetailsVisible('medium', 'near'), true);
  assert.equal(areMicroDetailsVisible('medium', 'far'), false);
  assert.equal(areMicroDetailsVisible('high', 'far'), true);

  // Plant sway disables on low, clock always ticks at 1Hz
  assert.equal(getAmbientAnimationScale('low', 'plant_sway'), 0);
  assert.ok(getAmbientAnimationScale('medium', 'plant_sway') > 0);
  assert.equal(getAmbientAnimationScale('low', 'clock'), 1);

  // Gameplay-critical categories MUST NEVER be hidden at any quality or LOD
  const criticalCategories: VisualObjectCategory[] = [
    'player_avatar',
    'remote_avatar',
    'npc',
    'pet',
    'desk',
    'seat',
    'my_desk_item',
    'interactive_furniture',
    'zone_architecture',
  ];
  for (const cat of criticalCategories) {
    assert.equal(isGameplayCriticalCategory(cat), true);
    assert.equal(shouldRenderVisualObject('any-id', cat, 'low', 'far'), true);
  }
});

test('Office gameplay invariants (32x24m map, 6 zones, 50 A02 desks, 81 seats, 8 My Desk slots, A* nav)', () => {
  assert.equal(OFFICE_MAP_DATA.width, 32);
  assert.equal(OFFICE_MAP_DATA.depth, 24);
  assert.equal(OFFICE_MAP_DATA.zones.length, 6);
  assert.equal(OFFICE_CAPACITY_SUMMARY.a02DeskCount, 50);
  assert.equal(OFFICE_MAP_DATA.chairs.length, 81);
  assert.equal(DESK_SLOT_DEFINITIONS.length, 8);
  assert.equal(DESK_SURFACE_Y, 0.75);

  const validation = validateOfficeMapData(OFFICE_MAP_DATA);
  assert.equal(validation.valid, true, `Map validation issues: ${validation.issues.join('; ')}`);

  // Verify A* pathfinding from A01 Reception spawn to A04 Coffee Corner remains completely walkable
  const path = findWalkablePath(
    OFFICE_MAP_DATA.spawnPoint.x,
    OFFICE_MAP_DATA.spawnPoint.z,
    -9.5,
    -1.0,
    OFFICE_MAP_DATA,
  );
  assert.ok(path.length > 0, 'A* navigation between A01 Reception and A04 Coffee Corner must remain walkable');
});



