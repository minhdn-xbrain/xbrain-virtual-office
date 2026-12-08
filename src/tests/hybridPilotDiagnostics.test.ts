import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldWriter, writePlayer } from '../../shared/multiplayer/schema/WorldState';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import type { VisualPacket } from '../../shared/multiplayer/types/world';
import type { NetworkPlayerSnapshot } from '../kernel/types/world';
import {
  HybridPilotDiagnostics,
  parsePilotConfig,
  recordPilotDraw,
} from '../multiplayer/diagnostics/HybridPilotDiagnostics';
import { EntityReplicationAdapter } from '../multiplayer/replication/EntityReplicationAdapter';

const peer: NetworkPlayerSnapshot = {
  id: 'private-actor',
  nickname: 'private-name',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
  x: 0,
  y: 0,
  z: 0,
  rotationY: 0,
  sittingChairId: null,
  emote: null,
};

test('hybrid QA requires an explicit allowed-host per-tab opt-in with bounded controls', () => {
  const raw = '{"capture":true,"mode":"ws-only","bufferMs":240}';
  assert.deepEqual(parsePilotConfig('localhost', raw), { mode: 'ws-only', bufferMs: 240 });
  assert.deepEqual(parsePilotConfig('develop-xbrain-virtual-office.dangnhatminh09032002.workers.dev', raw), {
    mode: 'ws-only',
    bufferMs: 240,
  });
  for (const host of ['example.test', 'xbrain-virtual-office.dangnhatminh09032002.workers.dev']) {
    assert.equal(parsePilotConfig(host, raw), undefined);
  }
  for (const invalid of [null, 'true', '{}', raw.replace('240', '501'), raw.replace('true', 'false')]) {
    assert.equal(parsePilotConfig('localhost', invalid), undefined);
  }
});

test('hybrid QA observes real draw calls only and exposes stale fallback without changing selection', () => {
  let wall = 1000;
  const capture = new HybridPilotDiagnostics({ mode: 'hybrid' }, () => wall - 1000);
  const writer = createWorldWriter();
  const control = new EntityReplicationAdapter(240);
  const measured = new EntityReplicationAdapter(240, undefined, capture);
  writePlayer(writer.state, peer, 'private-epoch', 1);
  const full = writer.full();
  writer.discard();
  for (const replica of [control, measured]) replica.apply(full, wall);
  writePlayer(writer.state, { ...peer, x: 0.1 }, 'private-epoch', 2);
  const patch = writer.patch();
  wall = 1200;
  for (const replica of [control, measured]) replica.apply(patch, wall);

  wall = 1300;
  const packet: VisualPacket = {
    v: ROOM_PROTOCOL_VERSION,
    epoch: 'private-epoch',
    sequence: 5,
    streamSequence: 1,
    at: 12_000, // Not a receiver clock; no end-to-end age is inferred.
    transform: { ...peer, x: 1, animation: 'walk' as const },
  };
  for (const replica of [control, measured]) assert.equal(replica.acceptVisual(peer.id, packet, wall), 0);
  assert.equal(measured.acceptVisual(peer.id, packet, wall), undefined);

  const draw = () => {
    const pose = measured.player(peer.id, wall);
    assert.deepEqual(pose, control.player(peer.id, wall));
    assert.ok(pose);
    recordPilotDraw(pose);
    return pose;
  };

  wall = 1375;
  const sampled = measured.player(peer.id, wall);
  assert.equal(sampled?.x, 1);
  assert.equal(
    capture.inspect().events.some(({ kind }) => kind === 'remote-draw'),
    false,
  );
  draw();
  draw(); // Multiple passes of the same pose are deduplicated.
  assert.equal(capture.inspect().events.filter(({ kind }) => kind === 'remote-draw').length, 1);
  wall = 1579;
  assert.equal(draw().x, 1);
  wall = 1580;
  assert.ok(Math.abs(draw().x - 0.1) < 0.0001);
  const events = capture.inspect().events;
  const rendered = events.filter(({ kind }) => kind === 'remote-draw');
  assert.equal(capture.peerSlot(peer.id), 1);
  assert.deepEqual(
    rendered.map(({ source, seq, ageMs }) => [source, seq, ageMs]),
    [
      ['sfu', 5, 75],
      ['websocket', 2, 380],
    ],
  );
  assert.equal(rendered[1].transition, 'stale');
  assert.ok(Math.abs((rendered[1].deltaMeters ?? -1) - 0.9) < 0.0001);
  assert.equal(capture.inspect().counters.staleFallback, 1);
  assert.equal(capture.inspect().counters.rejected, 1);
  assert.equal(JSON.stringify(events).includes('private-'), false);
});

test('hybrid telemetry ring is bounded and old render leases cannot leak across capture reset', () => {
  const capture = new HybridPilotDiagnostics({ mode: 'hybrid' }, () => 10);
  for (let i = 0; i < 520; i++) capture.transport('buffer-drop');
  const { events, counters } = capture.inspect();
  assert.equal(counters['buffer-drop'], 520);
  assert.equal(events.length, 512);
  assert.equal(events[0].serial, 9);
  assert.equal(events.at(-1)?.serial, 520);
  capture.selected(peer, { source: 'sfu', seq: 4, arrivedAt: 4, stale: false, generation: 1 });
  capture.reset();
  capture.checkpoint(peer.id, 0);
  recordPilotDraw(peer);
  assert.equal(
    capture.inspect().events.some(({ kind }) => kind === 'remote-draw'),
    false,
  );
});
