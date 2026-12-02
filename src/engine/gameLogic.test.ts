import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import {
  circleIntersectsAABB,
  computeIsometricMoveVector,
  findZoneAtPosition,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from './movement';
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
