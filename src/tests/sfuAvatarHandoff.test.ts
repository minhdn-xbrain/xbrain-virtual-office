import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldWriter, writePlayer } from '../../shared/multiplayer/schema/WorldState';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import type { NetworkPlayerSnapshot } from '../kernel/types/world';
import { EntityReplicationAdapter } from '../multiplayer/replication/EntityReplicationAdapter';

const actor: NetworkPlayerSnapshot = {
  id: 'peer',
  x: 0,
  y: 0,
  z: 0,
  rotationY: 0,
  nickname: 'Peer',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
  sittingChairId: null,
  emote: null,
  animation: 'walk',
  vx: 4.4,
  isMoving: true,
  zoneId: 'A01',
};

function fixture(pilot = true) {
  const writer = createWorldWriter();
  const replica = new EntityReplicationAdapter(240);
  const ws = (pose: NetworkPlayerSnapshot, at: number, sequence: number, epoch = 'session', full = false) => {
    writePlayer(writer.state, pose, epoch, sequence);
    replica.apply(full ? writer.full() : writer.patch(), at);
    writer.discard();
  };
  const rtc = (pose: NetworkPlayerSnapshot, at: number, sequence: number, streamSequence: number, epoch = 'session') =>
    replica.acceptVisual(
      pose.id,
      { v: ROOM_PROTOCOL_VERSION, epoch, sequence, streamSequence, at: at - 5, transform: pose },
      at,
    );
  if (pilot) replica.enableAvatarHandoffs();
  ws(actor, 1_000, 0, 'session', true);
  const draw = (now: number, allowSfu = true) => {
    const sample = replica.avatarPose(actor.id, now, allowSfu) ?? replica.player(actor.id, now);
    assert.ok(sample);
    replica.confirmAvatarDraw(sample);
    return sample;
  };
  return { replica, ws, rtc, draw };
}

function coherent(pilot: boolean, resume = false) {
  const { replica, ws, rtc, draw } = fixture(pilot);
  const events: { kind: 'ws' | 'rtc'; at: number; pose: NetworkPlayerSnapshot; seq: number; stream: number }[] = [];
  let seq = 0;
  for (let t = 1_025; t <= 2_450; t += 25) {
    const pose = { ...actor, x: ((t - 1_000) / 1_000) * 4.4 };
    events.push({ kind: 'ws', at: t + 50, pose, seq: ++seq, stream: 0 });
    const visualSeq = ++seq;
    if (t <= 1_600 || (resume && t >= 1_900)) {
      events.push({ kind: 'rtc', at: t + 5, pose, seq: visualSeq, stream: (t - 1_000) / 25 });
    }
  }
  const rendered = new Map<number, number>();
  for (let now = 1_005; now <= 2_400; now += 5) {
    for (const event of events.filter(({ at }) => at === now)) {
      if (event.kind === 'ws') ws(event.pose, now, event.seq);
      else assert.notEqual(rtc(event.pose, now, event.seq, event.stream), undefined);
    }
    // Off-screen/UI consumers sample the old API many times, but do not advance the renderer's clock.
    for (let i = 0; i < 3; i++) replica.player(actor.id, now + i);
    rendered.set(now, draw(now).x);
  }
  const x = (at: number) => {
    const value = rendered.get(at);
    assert.notEqual(value, undefined);
    return value!;
  };
  return {
    x,
    worstReverse: Math.min(...Array.from(rendered, ([time]) => (time >= 1_605 ? x(time) - x(time - 5) : 0))),
  };
}

test('coherent SFU loss does not rewind the avatar on healthy WebSocket fallback', () => {
  const old = coherent(false);
  assert.ok(old.worstReverse < -0.9, `expected exact legacy RED; saw ${old.worstReverse}`);
  const pilot = coherent(true);
  assert.ok(pilot.worstReverse >= -0.25, `pilot reversed ${pilot.worstReverse}m`);
  assert.ok(pilot.x(1_750) - pilot.x(1_675) > 0.1, 'progress within three 25 ms WebSocket updates');
});

test('returning SFU does not cause a visible source-switch spike under coherent motion', () => {
  const pilot = coherent(true, true);
  assert.ok(pilot.worstReverse >= -0.25);
  for (let now = 1_905; now <= 2_400; now += 5) {
    const delta = pilot.x(now) - pilot.x(now - 5);
    assert.ok(Math.abs(delta) <= 0.25, `unexpected handoff delta ${delta}m at ${now}`);
  }
});

test('only a submitted avatar draw can seed continuity, never an unrendered pose read', () => {
  const { replica, ws, rtc, draw } = fixture();
  ws({ ...actor, x: 0.8 }, 1_100, 1);
  assert.equal(rtc({ ...actor, x: 1 }, 1_130, 3, 1), 0);
  assert.equal(draw(1_205).x, 1);
  assert.equal(rtc({ ...actor, x: 1.9 }, 1_250, 4, 2), 0);
  assert.equal(replica.avatarPose(actor.id, 1_325, true)?.x, 1.9); // This pose never reached the callback.
  ws({ ...actor, x: 1.2 }, 1_330, 5);
  assert.equal(draw(1_330).x, 1);
});

test('chairs, zone changes, hard teleport and epoch replacement bypass continuity immediately', () => {
  for (const [changed, epoch] of [
    [{ ...actor, x: 1.4, sittingChairId: 'chair-1' }, 'session'],
    [{ ...actor, x: 1.5, zoneId: 'A02' }, 'session'],
    [{ ...actor, x: 6.5 }, 'session'],
    [{ ...actor, x: 0.5 }, 'new-session'],
  ] as const) {
    const { replica, ws, rtc, draw } = fixture();
    ws({ ...actor, x: 0.8 }, 1_100, 1);
    assert.equal(rtc({ ...actor, x: 1 }, 1_130, 3, 1), 0);
    assert.equal(draw(1_205).x, 1);
    ws(changed, 1_210, 4, epoch);
    assert.ok(Math.abs(draw(1_210).x - changed.x) < 0.001);
    assert.equal(replica.player(actor.id)?.sittingChairId, changed.sittingChairId);
    assert.equal(rtc(actor, 1_250, 6, 2, 'session'), undefined);
  }
});

test('closing a pilot lease stops rendering SFU immediately; losing both paths does not extrapolate', () => {
  const { replica, ws, rtc, draw } = fixture();
  ws({ ...actor, x: 0.8 }, 1_100, 1);
  assert.equal(rtc({ ...actor, x: 1 }, 1_130, 3, 1), 0);
  assert.equal(draw(1_205).x, 1);
  assert.equal(draw(1_210, false).x, 1); // Same last drawn location on the cutoff frame.
  assert.ok(Math.abs(draw(1_450, false).x - 0.8) < 0.05);
  assert.ok(Math.abs(draw(1_530, false).x - 0.8) < 0.001);
  replica.clear();
  assert.equal(replica.avatarPose(actor.id, 1_510, false), undefined);
});
