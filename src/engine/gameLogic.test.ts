import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import {
  circleIntersectsAABB,
  computeCameraRelativeMoveVector,
  computeIsometricMoveVector,
  findZoneAtPosition,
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
  computeSafeStandPosition,
  findNearestAvailableChair,
  sanitizeChatMessage,
} from './interaction';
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

test('collision solver prevents walking through outer walls and furniture', () => {
  // Attempt to walk straight through the West wall (x = -12)
  const clampedWest = resolveMovementWithCollision(
    -11.0,
    5.0,
    -5.0,
    0,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );
  assert.ok(clampedWest.x >= -11.45, `Expected x >= -11.45, got ${clampedWest.x}`);

  // Attempt to walk through the conference table in Meeting Room (centered at -8.2, -5.5)
  const conferenceTableBox = OFFICE_MAP_DATA.colliders.find(
    (c) => c.id === 'col-prop-conference-table',
  );
  assert.ok(conferenceTableBox, 'Conference table collider must exist');

  const blockedByTable = resolveMovementWithCollision(
    -8.2,
    -3.8,
    0,
    -2.0,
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
      spawnX: -7.2,
      spawnZ: 5.8,
      spawnYaw: 0,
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
  // Standing near West solid wall (x = -11.75 inner face), radius 0.34 -> safe x >= -11.38
  // Move diagonally North-West (-1.2, -1.2): X must stop at wall, Z must keep sliding North!
  const startX = -11.2;
  const startZ = 4.0;
  const slid = resolveMovementWithCollision(
    startX,
    startZ,
    -1.2,
    -1.2,
    PLAYER_RADIUS,
    OFFICE_MAP_DATA,
  );

  assert.ok(slid.x >= -11.45, `Must not penetrate West wall, got x=${slid.x}`);
  assert.ok(
    slid.z < startZ - 0.95,
    `Must slide freely along wall on Z axis, start=${startZ}, got z=${slid.z}`,
  );
});

test('third-person multi-ray camera collision pulls camera in front of solid walls', () => {
  const obstacles = buildCameraObstacleBoxes(OFFICE_MAP_DATA);
  assert.ok(obstacles.length > 0, 'Should collect solid wall & large furniture boxes');

  // Target inside Reception near West wall (x = -10.5, y = 1.32, z = 5.0),
  // desired camera behind West wall at x = -15.0 (through wall at x = -11.875)
  const blocked = resolveThirdPersonCameraDistance(
    -10.5,
    1.32,
    5.0,
    -15.0,
    2.4,
    5.0,
    obstacles,
  );
  assert.equal(blocked.obstructed, true);
  assert.ok(
    blocked.distance < 1.35,
    `Camera should pull safely inside West wall, got dist=${blocked.distance}`,
  );

  // Open sightline in center corridor should NOT be obstructed
  const clear = resolveThirdPersonCameraDistance(
    -3.3,
    1.32,
    0.0,
    -3.3,
    2.5,
    3.5,
    obstacles,
  );
  assert.equal(clear.obstructed, false);
});
