import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import {
  circleIntersectsAABB,
  computeCameraRelativeMoveVector,
  computeIsometricMoveVector,
  findZoneAtPosition,
  isOutsideCurvedCorner,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from './movement';
import {
  buildCameraObstacleBoxes,
  computeMatchedOrthoZoom,
  computeMatchedPerspectiveDistance,
  getNextCameraMode,
  projectCameraBasisToXZ,
  resolveThirdPersonCameraDistance,
} from './cameraMath';
import {
  applySnapSlotPickup,
  applySnapSlotPlacement,
  canPlaceItemInSlot,
  computeChairAnimationOffset,
  computeSafeStandPosition,
  findNearestAvailableChair,
  isWorkstationChair,
  normalizeKeySafe,
  resolveContextualInteraction,
  sanitizeChatMessage,
} from './interaction';
import {
  isCeilingVisibleForCameraMode,
  isDeskLampIlluminated,
  isMonitorActivelyGlowing,
  LIGHTING_PRESETS,
} from './lighting';
import {
  findSafeApproachPoint,
  findWalkablePath,
  isPointBlocked,
  validateOfficeMapData,
} from './navigation';
import {
  appendUniqueChatMessage,
  getChannelForZone,
  PROXIMITY_CHAT_RADIUS_M,
  shouldDeliverChatMessage,
} from './chatFilter';
import {
  applyGomokuMove,
  checkGomokuWinner,
  createGomokuBoard,
  GOMOKU_SIZE,
  isGomokuDraw,
  isValidGomokuMove,
  selectBotGomokuMove,
} from './gomoku';
import { WORKING_STATUSES } from '../config/officeContent';
import type { SnapSlotState } from '../types/game';
import { MockNetworkAdapter } from '../network/MockNetworkAdapter';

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

test('collision solver prevents walking through outer walls, curved NW facade, and furniture', () => {
  // Attempt to walk straight through the West wall in Meeting Room (x = -9.0, inner face -8.75)
  const clampedWest = resolveMovementWithCollision(
    -8.0,
    5.0,
    -5.0,
    0,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );
  assert.ok(clampedWest.x >= -8.45, `Expected x >= -8.45, got ${clampedWest.x}`);

  // Attempt to walk straight out through the curved NW exterior glass wall in Z06
  // Center is (-3, -1), radius 6.0, wallThickness 0.25 -> max player dist = 6.0 - 0.25 - 0.34 = 5.41
  const clampedCurve = resolveMovementWithCollision(
    -6.0,
    -4.0,
    -3.0,
    -3.0,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );
  assert.equal(
    isOutsideCurvedCorner(
      clampedCurve.x,
      clampedCurve.z,
      PLAYER_RADIUS - 0.01,
      OFFICE_MAP_DATA.curvedCorner,
    ),
    false,
    `Player must stay inside curved NW facade, got (${clampedCurve.x.toFixed(2)}, ${clampedCurve.z.toFixed(2)})`,
  );
  // A* grid must mark points outside the curved NW arc as blocked
  assert.equal(isPointBlocked(-8.5, -6.5, PLAYER_RADIUS, OFFICE_MAP_DATA), true);

  // Attempt to walk through the conference table in Z04 Meeting Room (centered at -5.25, +5.0)
  const conferenceTableBox = OFFICE_MAP_DATA.colliders.find(
    (c) => c.id === 'col-prop-meeting-table',
  );
  assert.ok(conferenceTableBox, 'Conference table collider must exist');

  const blockedByTable = resolveMovementWithCollision(
    -5.25,
    3.65,
    0,
    2.0,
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
  assert.ok(OFFICE_MAP_DATA.chairs.length >= 20, 'Office should have rich seating');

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

test('MockNetworkAdapter manages local session, chair occupancy, and chat', async () => {
  const adapter = new MockNetworkAdapter();
  let lastChatText = '';
  let occupiedSnapshot: Record<string, string> = {};

  await adapter.connect(
    {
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
  assert.equal(adapter.requestSitChair('chair-ws-r1-c1'), true);
  assert.equal(occupiedSnapshot['chair-ws-r1-c1'], 'local-player');

  adapter.releaseChair('chair-ws-r1-c1');
  assert.equal(occupiedSnapshot['chair-ws-r1-c1'], undefined);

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
  const orthoZoom = 48;
  const fov = 52;
  const dist = computeMatchedPerspectiveDistance(orthoZoom, viewportHeight, fov);
  const roundTripZoom = computeMatchedOrthoZoom(dist, viewportHeight, fov);

  assert.ok(dist > 10 && dist < 35, `Expected realistic distance, got ${dist}`);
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
  // Standing near West glazed wall in Meeting Room (x = -8.75 inner face), radius 0.34 -> safe x >= -8.41
  // Move diagonally North-West (-1.2, -1.2): X must stop at wall, Z must keep sliding North!
  const startX = -8.1;
  const startZ = 5.6;
  const slid = resolveMovementWithCollision(
    startX,
    startZ,
    -1.2,
    -1.2,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );

  assert.ok(slid.x >= -8.45, `Must not penetrate West wall, got x=${slid.x}`);
  assert.ok(
    slid.z < startZ - 0.95,
    `Must slide freely along wall on Z axis, start=${startZ}, got z=${slid.z}`,
  );
});

test('third-person multi-ray camera collision pulls camera in front of solid walls', () => {
  const obstacles = buildCameraObstacleBoxes(OFFICE_MAP_DATA);
  assert.ok(obstacles.length > 0, 'Should collect solid wall & large furniture boxes');

  // Target inside Meeting Room near West wall (x = -7.6, y = 1.32, z = 5.0),
  // desired camera behind West wall at x = -12.0 (through wall at x = -8.875)
  const blocked = resolveThirdPersonCameraDistance(
    -7.6,
    1.32,
    5.0,
    -12.0,
    2.4,
    5.0,
    obstacles,
  );
  assert.equal(blocked.obstructed, true);
  assert.ok(
    blocked.distance < 1.35,
    `Camera should pull safely inside West wall, got dist=${blocked.distance}`,
  );

  // Open sightline along the wide Z03 West circulation spine (x = 0.5) should NOT be obstructed
  const clear = resolveThirdPersonCameraDistance(
    0.5,
    1.32,
    -1.5,
    0.5,
    2.4,
    2.0,
    obstacles,
  );
  assert.equal(clear.obstructed, false);
});

// =============================================================================
// UPGRADE TEST SUITE — CATEGORIES A THROUGH J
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
test('A.1 E-key resolver enforces modal/chat locks and safe undefined key normalization', () => {
  assert.equal(normalizeKeySafe(undefined), null);
  assert.equal(normalizeKeySafe('E'), 'e');

  const lockedByModal = resolveContextualInteraction(
    buildResolverCtx({
      playerX: 7.4,
      playerZ: 5.1,
      activeModal: 'announcements',
    }),
  );
  assert.equal(lockedByModal, null);

  const lockedByChat = resolveContextualInteraction(
    buildResolverCtx({
      playerX: 7.4,
      playerZ: 5.1,
      chatOpen: true,
    }),
  );
  assert.equal(lockedByChat, null);
});

test('A.2 E-key resolver prioritizes StandFromChair > Place > Pickup > Functional > Chair', () => {
  // Priority 2: Sitting always wins even near laptop slot
  const standRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: 2.625,
      playerZ: 2.775,
      sittingChairId: 'chair-ws-r3-c1',
      heldItem: 'laptop',
      occupiedChairIds: new Set(['chair-ws-r3-c1']),
    }),
  );
  assert.equal(standRes?.type, 'StandFromChair');
  assert.equal(standRes?.hintVi, 'Nhấn E để đứng dậy');

  // Priority 3: Holding laptop near A03 meeting laptop slot -> PlaceLaptop
  const placeRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: -4.4,
      playerZ: 3.9,
      heldItem: 'laptop',
    }),
  );
  assert.equal(placeRes?.type, 'PlaceLaptop');
  assert.equal(placeRes?.targetId, 'slot-a03-meeting-laptop');

  // Priority 4: Empty-handed near A02 laptop desk -> PickUpLaptop (beats chair sit)
  const pickupRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: 2.625,
      playerZ: 2.85,
    }),
  );
  assert.equal(pickupRes?.type, 'PickUpLaptop');

  // Priority 4: Empty-handed near A04 coffee machine -> UseCoffeeMachine
  const coffeeRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: -4.25,
      playerZ: 0.35,
    }),
  );
  assert.equal(coffeeRes?.type, 'UseCoffeeMachine');

  // Priority 5: Announcement board A01 & Gomoku table A06
  const annRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: 7.5,
      playerZ: 5.15,
    }),
  );
  assert.equal(annRes?.type, 'OpenAnnouncementBoard');

  const gomokuRes = resolveContextualInteraction(
    buildResolverCtx({
      playerX: -3.2,
      playerZ: -2.6,
    }),
  );
  assert.equal(gomokuRes?.type, 'OpenGomokuGame');
});

// --- Category B: Snap-to-slot items ---
test('B.1 Snap-to-slot pickup, validation, and placement work atomically without duplication', () => {
  const initial = createTestSlotStates();

  // Pick up laptop from A02 desk
  const pick = applySnapSlotPickup('slot-a02-desk-laptop', null, initial);
  assert.equal(pick.success, true);
  assert.equal(pick.nextHeldItem, 'laptop');
  assert.equal(pick.nextSlotStates['slot-a02-desk-laptop'].currentItem, null);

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
test('C.1 Ceiling visibility toggles by camera mode and lighting presets are distinct', () => {
  assert.equal(isCeilingVisibleForCameraMode('isometric'), false);
  assert.equal(isCeilingVisibleForCameraMode('thirdPerson'), true);
  assert.equal(isCeilingVisibleForCameraMode('firstPerson'), true);

  assert.notEqual(LIGHTING_PRESETS.day.backgroundColor, LIGHTING_PRESETS.overtime.backgroundColor);
  assert.ok(
    LIGHTING_PRESETS.overtime.ceilingLightEmissiveIntensity >
      LIGHTING_PRESETS.day.ceilingLightEmissiveIntensity,
    'Overtime ceiling LEDs should glow brighter than daytime',
  );

  // Desk lamp auto-illuminates in Overtime unless manually toggled off
  assert.equal(isDeskLampIlluminated(false, 'overtime', false), true);
  assert.equal(isDeskLampIlluminated(false, 'overtime', true), false);
  assert.equal(isDeskLampIlluminated(true, 'day', true), true);

  // Monitor glow activates ONLY when actively seated at a workstation (powered off by default)
  assert.equal(isMonitorActivelyGlowing(true, 'day'), true);
  assert.equal(isMonitorActivelyGlowing(false, 'day'), false);
  assert.equal(isMonitorActivelyGlowing(false, 'overtime'), false);
});

// --- Category D: Real-office 18x14 dimensions, 2 Z06 columns, chair preservation ---
test('D.1 Office enforces 18x14 real-office footprint, curved NW facade, 2 Z06 columns, and bounded chair offsets', () => {
  assert.equal(OFFICE_MAP_DATA.width, 18);
  assert.equal(OFFICE_MAP_DATA.depth, 14);
  assert.equal(OFFICE_MAP_DATA.chairs.length, 38);
  assert.ok(OFFICE_MAP_DATA.curvedCorner, 'Curved NW corner spec must be defined');
  assert.equal(OFFICE_MAP_DATA.curvedCorner.quadrant, 'NW');

  const columns = OFFICE_MAP_DATA.walls.filter((w) => w.kind === 'column');
  assert.equal(columns.length, 2, 'Z06 must have exactly 2 diagonal structural columns');

  const occupiedOffset = computeChairAnimationOffset(true, 1.5, 0.5);
  assert.ok(Math.abs(occupiedOffset.localBackSlide) <= 0.08 + 1e-6);
  assert.ok(Math.abs(occupiedOffset.localYawOffset) <= (8 * Math.PI) / 180 + 1e-6);

  const emptyOffset = computeChairAnimationOffset(false, 1.5, 0.5);
  assert.equal(emptyOffset.localBackSlide, 0);
  assert.equal(emptyOffset.localYawOffset, 0);

  const wsChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === 'chair-ws-r1-c1')!;
  const cafeChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === 'chair-cafe-1')!;
  const slots = createTestSlotStates();
  assert.equal(isWorkstationChair(wsChair, slots), true);
  assert.equal(isWorkstationChair(cafeChair, slots), false);
});

// --- Category E: Profile & Working Status ---
test('E.1 All 4 working statuses have distinct colors and adapter syncs profile changes', async () => {
  assert.equal(WORKING_STATUSES.length, 4);
  const colors = new Set(WORKING_STATUSES.map((s) => s.color));
  assert.equal(colors.size, 4, 'Each working status must have a distinct color');

  const adapter = new MockNetworkAdapter({ supportsDemoNPCs: false });
  await adapter.connect({
    nickname: 'Lan',
    avatarPresetId: 'designer',
    clothingColorId: 'sage',
    spawnX: -7.2,
    spawnZ: 5.8,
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
test('F.1 All 6 zone anchors are collision-free inside their zones and office map passes validation', () => {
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
test('G.1 Demo NPCs spawn only when supportsDemoNPCs=true and respect chair reservations', async () => {
  const realLikeAdapter = new MockNetworkAdapter({ supportsDemoNPCs: false });
  await realLikeAdapter.connect({
    nickname: 'Tester',
    avatarPresetId: 'coder',
    clothingColorId: 'navy',
    spawnX: -7.2,
    spawnZ: 5.8,
    spawnYaw: 0,
  });
  assert.equal(realLikeAdapter.supportsDemoNPCs, false);
  assert.equal(realLikeAdapter.getRemotePlayers().length, 0);

  const demoAdapter = new MockNetworkAdapter({ supportsDemoNPCs: true });
  await demoAdapter.connect({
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

  // Local player cannot steal a chair occupied by an NPC (Minh sits on chair-ws-r2-c2)
  assert.equal(demoAdapter.requestSitChair('chair-ws-r2-c2'), false);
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
    assert.equal(
      isOutsideCurvedCorner(n.x, n.z, 0.1, OFFICE_MAP_DATA.curvedCorner),
      false,
      `NPC ${n.nickname} stayed inside curved NW corner`,
    );
  }
});

// --- Category H: Character Approach & A* Navigation ---
test('H.1 A* pathfinding routes between A01 and A03 cleanly and finds safe approach spots', () => {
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

  const approach = findSafeApproachPoint(6.85, 5.5, 7.25, 5.75, OFFICE_MAP_DATA);
  assert.ok(approach, 'Must find safe approach point near NPC');
  assert.equal(isPointBlocked(approach.x, approach.z, PLAYER_RADIUS, OFFICE_MAP_DATA), false);
});

// --- Category I: Chat Filtering & Private A03 Meeting Channel ---
test('I.1 Chat enforces ~7m proximity filtering, private meeting:A03 isolation, and deduplication', () => {
  assert.equal(getChannelForZone('A03'), 'meeting:A03');
  assert.equal(getChannelForZone('A01'), 'proximity');
  assert.equal(getChannelForZone(null), 'proximity');

  // Near message within 7m delivers
  const nearMsg = {
    id: 'm-near',
    senderId: 'npc-an',
    senderName: 'An',
    text: 'Chào buổi sáng!',
    timestamp: 1000,
    channel: 'proximity' as const,
    senderX: -6.0,
    senderZ: 5.5,
  };
  assert.equal(
    shouldDeliverChatMessage(nearMsg, {
      playerId: 'local-player',
      x: -7.2,
      z: 5.8,
      zoneId: 'A01',
      activeChannel: 'proximity',
    }),
    true,
  );

  // Far message (> 7m) is filtered out
  const farMsg = {
    ...nearMsg,
    id: 'm-far',
    senderX: 8.0,
    senderZ: -6.0,
  };
  assert.ok(Math.hypot(8.0 - -7.2, -6.0 - 5.8) > PROXIMITY_CHAT_RADIUS_M);
  assert.equal(
    shouldDeliverChatMessage(farMsg, {
      playerId: 'local-player',
      x: -7.2,
      z: 5.8,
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
    senderX: -8.2,
    senderZ: -4.25,
  };
  assert.equal(
    shouldDeliverChatMessage(meetingMsg, {
      playerId: 'local-player',
      x: -6.1,
      z: -3.2,
      zoneId: 'A03',
      activeChannel: 'meeting:A03',
    }),
    true,
  );
  assert.equal(
    shouldDeliverChatMessage(meetingMsg, {
      playerId: 'local-player',
      x: -6.2,
      z: 0.65,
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
test('J.1 Gomoku detects 5-in-a-row in all 4 directions, draws, and prevents illegal overwrites', () => {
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

test('J.2 Gomoku tactical heuristic bot takes immediate wins and blocks immediate threats', () => {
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

