import assert from 'node:assert/strict';
import test from 'node:test';
import type { RoomTransform } from '../../shared/multiplayer/types/world';
import { acceptMovement } from '../../worker/realtime/MovementAuthority';
import type { NetworkPlayerSnapshot } from '../kernel/types/world';
import { ClientPrediction } from '../multiplayer/prediction/ClientPrediction';

const frame = 1 / 60;
const smoothing = 1 - Math.exp(-14 * frame);
const pose = (x: number, z = 9.5): RoomTransform => ({ x, y: 0, z, rotationY: 0, animation: 'walk' });
const expectMovement = (actual: { x: number; z: number } | undefined, x: number, z = 0): void => {
  assert.ok(actual, 'Expected a correction');
  assert.ok(Math.abs(actual.x - x) < 1e-9, `x: expected ${x}, got ${actual.x}`);
  assert.ok(Math.abs(actual.z - z) < 1e-9, `z: expected ${z}, got ${actual.z}`);
};

test('rebases two delayed valid server clamps instead of backing up twice', () => {
  const start: NetworkPlayerSnapshot = {
    ...pose(12),
    id: 'employee:prediction-test',
    nickname: 'Test',
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    sittingChairId: null,
    emote: null,
  };
  const p = new ClientPrediction(0.05);
  const first = pose(15);
  const second = pose(15.055);
  p.record(1, first);
  p.record(2, second);
  const a = acceptMovement(start, first, 50);
  const b = acceptMovement(a.player, second, 50);
  assert.equal(a.invalid || b.invalid, false);
  assert.equal(a.corrected && b.corrected, true);
  const applied = a.player.x - first.x;
  p.acknowledge(1, a.player, a.corrected);
  expectMovement(p.consume(frame), applied);
  p.acknowledge(2, b.player, b.corrected);
  expectMovement(p.consume(frame), (b.player.x - second.x - applied) * smoothing);
});

test('only subtracts corrections applied after each checkpoint, on both axes', () => {
  const p = new ClientPrediction(0.05);
  p.record(1, pose(3, 3));
  p.record(2, pose(4, 4));
  p.acknowledge(1, pose(2.4, 3.8), true);
  expectMovement(p.consume(frame), -0.6 * smoothing, 0.8 * smoothing);
  p.record(3, pose(5, 5));
  p.acknowledge(2, pose(3.4, 4.8), true);
  const x = -0.6 * (1 - smoothing) * smoothing;
  const z = 0.8 * (1 - smoothing) * smoothing;
  expectMovement(p.consume(frame), x, z);
  p.acknowledge(3, pose(5.1, 4.75), true);
  expectMovement(p.consume(frame), (0.1 - x) * smoothing, (-0.25 - z) * smoothing);
});

test('a newer exact ACK supersedes unapplied correction or restores an applied offset', () => {
  for (const consumed of [false, true]) {
    const p = new ClientPrediction(0.05);
    p.record(1, pose(2.5));
    p.record(2, pose(2.5625));
    p.acknowledge(1, pose(0.5), true);
    if (consumed) expectMovement(p.consume(frame), -2);
    p.acknowledge(2, pose(2.5625), false);
    if (consumed) expectMovement(p.consume(frame), 2);
    else assert.equal(p.consume(frame), undefined);
  }
});

test('a divergent, ignored seated or working transform does not steer the avatar', () => {
  for (const animation of ['sit', 'work'] as const) {
    const p = new ClientPrediction(0.05);
    p.record(1, pose(2.5));
    p.record(2, { ...pose(2.5625), animation });
    p.acknowledge(1, pose(0.5), true);
    expectMovement(p.consume(frame), -2);
    p.acknowledge(2, pose(0.25), false);
    assert.equal(p.consume(frame), undefined);
  }
});

test('retry and stale ACKs cannot replace pending correction; reset clears correction and sequence', () => {
  const p = new ClientPrediction(0.05);
  p.record(1, pose(2.5));
  p.record(2, pose(2.5625));
  p.record(3, pose(2.625));
  p.acknowledge(1, pose(0.5), true);
  assert.equal(p.acknowledge(3, pose(12), false, true), 0);
  assert.equal(p.acknowledge(2, pose(12), true), undefined);
  expectMovement(p.consume(frame), -2);
  p.record(4, pose(9));
  p.acknowledge(4, pose(8), true);
  p.reset();
  assert.equal(p.consume(frame), undefined);
  assert.equal(p.acknowledge(4, pose(8), true), undefined);
  p.record(1, pose(4));
  p.acknowledge(1, pose(3), true);
  expectMovement(p.consume(frame), -smoothing);
});
