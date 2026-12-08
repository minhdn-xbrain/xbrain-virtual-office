import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptMovement } from '../../worker/realtime/MovementAuthority';
import type { NetworkPlayerSnapshot } from '../kernel/types/world';
import { circleIntersectsAABB, PLAYER_RADIUS, resolveMovementWithCollision } from '../world/engine/movement';
import { officeMapWithDoor } from '../world/engine/officeDoors';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import type { AABB } from '../world/types/worldTypes';

const officeStart = { x: 12.4625, z: 1.25 };
const vertical: AABB = { id: 'vertical', minX: 0, maxX: 0.12, minZ: -3, maxZ: 3 };
const horizontal: AABB = { id: 'horizontal', minX: -3, maxX: 3, minZ: 0, maxZ: 0.12 };
const convex: AABB = { id: 'convex', minX: 0, maxX: 1, minZ: 0, maxZ: 1 };
const mapWith = (...colliders: AABB[]) => ({ halfWidth: 4, halfDepth: 4, colliders });
const player = (x: number, z: number): NetworkPlayerSnapshot => ({
  id: 'employee:slide-test',
  nickname: 'Collision Test',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
  sittingChairId: null,
  emote: null,
  x,
  y: 0,
  z,
  rotationY: 0,
  animation: 'walk',
});
const near = (actual: number, expected: number) => {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`);
};

test('an angled step along the actual A02 bookshelf advances its tangent only once per tick', () => {
  const bookshelf = OFFICE_MAP_DATA.colliders.find(({ id }) => id === 'col-prop-bookshelf-a02');
  assert.ok(bookshelf);
  let position = officeStart;
  for (let i = 0; i < 5; i++) {
    const next = resolveMovementWithCollision(position.x, position.z, 0.04, 0.06, PLAYER_RADIUS, OFFICE_MAP_DATA);
    near(next.z - position.z, 0.06);
    assert.ok(!circleIntersectsAABB(next.x, next.z, PLAYER_RADIUS, bookshelf));
    position = next;
  }
});

test('glancing around a convex corner uses no extra step and leaves no overlap', () => {
  const start = { x: -0.31, z: -0.28 };
  const dx = 0.13;
  const dz = 0.045;
  const next = resolveMovementWithCollision(start.x, start.z, dx, dz, PLAYER_RADIUS, mapWith(convex));
  assert.ok(!circleIntersectsAABB(next.x, next.z, PLAYER_RADIUS, convex));
  assert.ok(next.x > start.x, 'glancing input still travels around the corner');
  assert.ok(Math.hypot(next.x - start.x, next.z - start.z) <= Math.hypot(dx, dz) + 1e-4);
});

test('perpendicular inner walls still stop both components and substeps cannot cross a thin wall', () => {
  const inner = resolveMovementWithCollision(-0.4, -0.4, 0.15, 0.15, PLAYER_RADIUS, mapWith(vertical, horizontal));
  assert.ok(inner.x <= -PLAYER_RADIUS && inner.z <= -PLAYER_RADIUS);
  for (const wall of [vertical, horizontal]) {
    assert.ok(!circleIntersectsAABB(inner.x, inner.z, PLAYER_RADIUS, wall));
  }
  const fast = resolveMovementWithCollision(-0.7, 0, 1.2, 0, PLAYER_RADIUS, mapWith(vertical));
  assert.ok(fast.x <= -PLAYER_RADIUS);
  near(fast.z, 0);
});

test('a shallow starting overlap still depenetrates even without movement input', () => {
  const unstuck = resolveMovementWithCollision(-0.2, 0, 0, 0, PLAYER_RADIUS, mapWith(vertical));
  assert.ok(unstuck.x <= -PLAYER_RADIUS);
  assert.ok(!circleIntersectsAABB(unstuck.x, unstuck.z, PLAYER_RADIUS, vertical));
  near(unstuck.z, 0);
});

test('Worker and local movement share the bookshelf slide and respect the current door collider', () => {
  const raw = player(officeStart.x + 0.04, officeStart.z + 0.06);
  const local = resolveMovementWithCollision(officeStart.x, officeStart.z, 0.04, 0.06, PLAYER_RADIUS, OFFICE_MAP_DATA);
  const accepted = acceptMovement(player(officeStart.x, officeStart.z), raw, 50);
  assert.equal(accepted.invalid, false);
  near(accepted.player.x, local.x);
  near(accepted.player.z, local.z);
  near(accepted.player.z - officeStart.z, 0.06);

  for (const closed of [false, true]) {
    const start = player(-6.5, 6.5);
    const target = player(-5.5, 6.5);
    const worker = acceptMovement(start, target, 350, closed);
    const client = resolveMovementWithCollision(start.x, start.z, 1, 0, PLAYER_RADIUS, officeMapWithDoor(closed));
    near(worker.player.x, client.x);
    near(worker.player.z, client.z);
    if (closed) {
      assert.ok(worker.player.x <= -6.4);
      assert.equal(worker.corrected, true);
    } else {
      near(worker.player.x, target.x);
      assert.equal(worker.corrected, false);
    }
  }
});

test('unresolved contacts cannot turn a valid position into an overlapping endpoint', () => {
  const start = player(-7.922633087378927, -3.481659464016557);
  const dx = -1.3374766583230497;
  const dz = -1.0044066100895026;
  const map = officeMapWithDoor(true);
  const clear = (p: { x: number; z: number }) =>
    map.colliders.every((box) => !circleIntersectsAABB(p.x, p.z, PLAYER_RADIUS, box));
  assert.ok(clear(start));
  const local = resolveMovementWithCollision(start.x, start.z, dx, dz, PLAYER_RADIUS, map);
  const accepted = acceptMovement(start, player(start.x + dx, start.z + dz), 350, true);
  assert.ok(clear(local), 'local movement must not finish inside the pantry counter');
  assert.equal(accepted.invalid, false);
  assert.ok(clear(accepted.player), 'Worker must not move the player inside the pantry counter');
  assert.ok(Math.hypot(local.x - start.x, local.z - start.z) > 0.1, 'legal progress before contact is retained');
  near(accepted.player.x, local.x);
  near(accepted.player.z, local.z);
});
