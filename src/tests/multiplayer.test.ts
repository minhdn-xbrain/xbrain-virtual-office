import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorldReader, createWorldWriter, writeEntity, writePlayer } from '../../shared/multiplayer/schema/WorldState';
import type { NetworkPlayerSnapshot } from '../kernel/types/world';
import { KootaWorld } from '../multiplayer/ecs/KootaWorld';
import { SnapshotInterpolationAdapter } from '../multiplayer/interpolation/SnapshotInterpolationAdapter';
import { EntityReplicationAdapter } from '../multiplayer/replication/EntityReplicationAdapter';
import { HybridTransport } from '../multiplayer/transport/HybridTransport';
import { OfficeProfile } from '../multiplayer/profiles/NetworkProfile';

const player: NetworkPlayerSnapshot = {
  id: 'player', nickname: 'Player', avatarPresetId: 'minh', clothingColorId: 'sky',
  x: 0, y: 0, z: 0, rotationY: 0, sittingChairId: null, emote: null,
};

test('Colyseus round-trips the initial world and sends smaller component patches', () => {
  const writer = createWorldWriter();
  const read = createWorldReader();
  writePlayer(writer.state, player);
  const full = writer.full();
  assert.equal(read(full).state.players.get(player.id)?.nickname, 'Player');
  writer.discard();
  writePlayer(writer.state, { ...player, x: 2, headYaw: 0.5 });
  const patch = writer.patch();
  assert.ok(patch.byteLength < full.byteLength);
  const transform = read(patch).state.players.get(player.id)?.transform;
  assert.equal(transform?.x, 2);
  assert.equal(transform?.headYaw, 0.5);
});

test('Koota stores and removes the replicated transform and equipment components', () => {
  const world = new KootaWorld();
  world.setPlayer(player);
  assert.equal(world.players().length, 1);
  world.setPlayer({ ...player, x: 5, vx: 2, heldItem: 'coffee' });
  assert.equal(world.player(player.id)?.x, 5);
  assert.equal(world.player(player.id)?.vx, 2);
  assert.equal(world.player(player.id)?.heldItem, 'coffee');
  world.remove(player.id);
  assert.equal(world.players().length, 0);
});

test('Geckos interpolates remote poses and retains the newest pose when updates stop', () => {
  const interpolation = new SnapshotInterpolationAdapter(100);
  interpolation.push(player.id, player, 1000);
  interpolation.push(player.id, { ...player, x: 2 }, 1200);
  assert.equal(interpolation.sample(player.id, 1200)?.x, 1);
  assert.equal(interpolation.sample(player.id, 1500)?.x, 2);
  interpolation.remove(player.id);
  assert.equal(interpolation.sample(player.id, 1600), undefined);
});

test('replication applies spawn and despawn to the client ECS', () => {
  const writer = createWorldWriter();
  const replica = new EntityReplicationAdapter(100);
  writePlayer(writer.state, player);
  assert.equal(replica.apply(writer.full()).full, true);
  writer.discard();
  writeEntity(writer.state, { id: 'item:1', kind: 'item', itemId: 'wood', ownerId: player.id, x: 1, y: 0, z: 0, rotationY: 0, quantity: 1 });
  writer.state.revision++;
  replica.apply(writer.patch());
  assert.equal(replica.worldEntities()[0].ownerId, player.id);
  writer.discard();
  writer.state.entities.delete('item:1');
  writer.state.players.delete(player.id);
  writer.state.revision++;
  replica.apply(writer.patch());
  assert.deepEqual(replica.worldEntities(), []);
  assert.equal(replica.player(player.id), undefined);
});

test('hybrid transport sends coalesced checkpoints while SFU is unavailable', () => {
  const checkpoints: number[] = [];
  const visual: number[] = [];
  const sfu = { ready: false, send: (packet: { sequence: number }) => { visual.push(packet.sequence); return true; } };
  const transport = new HybridTransport({
    checkpoint: (_sequence, transform) => { checkpoints.push(transform.x); return true; },
  }, sfu, OfficeProfile);
  transport.tick(player, 'epoch', 40, 1000);
  transport.tick({ ...player, x: 1 }, 'epoch', 40, 1100);
  transport.tick({ ...player, x: 2 }, 'epoch', 40, 1200);
  assert.deepEqual(checkpoints, [0, 2]);
  assert.deepEqual(visual, []);
  sfu.ready = true;
  transport.tick({ ...player, x: 3 }, 'epoch', 40, 1230);
  assert.equal(visual.length, 1);
  sfu.ready = false;
  transport.tick({ ...player, x: 4 }, 'epoch', 40, 1400);
  assert.deepEqual(checkpoints, [0, 2, 4]);
});
