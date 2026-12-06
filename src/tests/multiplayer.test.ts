import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createWorldReader,
  createWorldWriter,
  writeEntity,
  writePlayer,
} from '../../shared/multiplayer/schema/WorldState';
import type { NetworkPlayerSnapshot } from '../kernel/types/world';
import { ClientPrediction } from '../multiplayer/prediction/ClientPrediction';
import { RoomVisibility, OFFSCREEN_COORDINATE } from '../../worker/realtime/RoomVisibility';
import { KootaWorld } from '../multiplayer/ecs/KootaWorld';
import { SnapshotInterpolationAdapter } from '../multiplayer/interpolation/SnapshotInterpolationAdapter';
import { EntityReplicationAdapter } from '../multiplayer/replication/EntityReplicationAdapter';
import { MultiplayerEngine } from '../multiplayer/MultiplayerEngine';
import type { RoomTransportListener } from '../kernel/ports/MultiplayerTransportPort';
import { messageText } from '../../shared/multiplayer/protocol/messages';
import { HybridTransport } from '../multiplayer/transport/HybridTransport';
import { OfficeProfile } from '../multiplayer/profiles/NetworkProfile';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';

const player: NetworkPlayerSnapshot = {
  id: 'player',
  nickname: 'Player',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
  x: 0,
  y: 0,
  z: 0,
  rotationY: 0,
  sittingChairId: null,
  emote: null,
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
  writeEntity(writer.state, {
    id: 'item:1',
    kind: 'item',
    itemId: 'wood',
    ownerId: player.id,
    x: 1,
    y: 0,
    z: 0,
    rotationY: 0,
    quantity: 1,
  });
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
  const sfu = {
    ready: false,
    send: (packet: { sequence: number }) => {
      visual.push(packet.sequence);
      return true;
    },
  };
  const transport = new HybridTransport(
    {
      checkpoint: (_sequence, transform) => {
        checkpoints.push(transform.x);
        return true;
      },
    },
    sfu,
    OfficeProfile,
  );
  transport.tick(player, 'epoch', 40, 1000);
  transport.tick({ ...player, x: 1 }, 'epoch', 40, 1024);
  transport.tick({ ...player, x: 2 }, 'epoch', 40, 1025);
  assert.deepEqual(checkpoints, [0, 2]);
  assert.deepEqual(visual, []);
  sfu.ready = true;
  transport.tick({ ...player, x: 3 }, 'epoch', 40, 1050);
  assert.deepEqual(checkpoints, [0, 2, 3]);
  assert.equal(visual.length, 1);
  sfu.ready = false;
  transport.tick({ ...player, x: 4 }, 'epoch', 40, 1075);
  assert.deepEqual(checkpoints, [0, 2, 3, 4]);
});

test('prediction ignores older and duplicate acknowledgements and backs off live retries', () => {
  const prediction = new ClientPrediction(0.05);
  prediction.record(1, player);
  prediction.record(2, player);
  assert.equal(prediction.acknowledge(2, { ...player, x: 3 }, true), 3);
  assert.equal(prediction.acknowledge(1, player, false, true), undefined);
  assert.equal(prediction.acknowledge(2, player, false), undefined);
  assert.deepEqual(prediction.consume(0.016), { x: 3, z: 0 });
  const sent: number[] = [];
  const transport = new HybridTransport(
    {
      checkpoint: (sequence) => {
        sent.push(sequence);
        return true;
      },
    },
    undefined,
    OfficeProfile,
  );
  transport.tick(player, 'epoch', 0, 1000);
  transport.retryCheckpoint(1010);
  transport.tick(player, 'epoch', 0, 1030);
  assert.deepEqual(sent, [1]);
  transport.tick(player, 'epoch', 0, 1035);
  assert.deepEqual(sent, [1, 2]);
});

test('a superseded transport callback cannot project metadata or end the active room', async () => {
  const listeners: RoomTransportListener[] = [];
  const engine = new MultiplayerEngine({
    open: (listener) => {
      listeners.push(listener);
    },
    send: () => true,
    close: () => {},
  });
  const payload = { ...player, playerId: player.id, spawnX: 0, spawnZ: 0, spawnYaw: 0 };
  const obsolete = engine.connect(payload);
  const rejected = assert.rejects(obsolete, /closed/);
  let notices = 0;
  let errors = 0;
  const current = engine.connect(payload, { onInventoryChange: () => notices++, onNetworkError: () => errors++ });
  await rejected;
  const [old, live] = listeners;
  old.close(4001);
  old.receive(messageText({ type: 'OFFICE_PROFILE_UPDATED', revision: 100 }));
  live.open();
  live.receive(
    messageText({
      type: 'ROOM_SNAPSHOT',
      roomId: 'office',
      playerId: player.id,
      epoch: 'live',
      sfuHz: 0,
      visibilityRadius: 14,
    }),
  );
  const writer = createWorldWriter();
  writePlayer(writer.state, player, 'live');
  live.receive(writer.full());
  await current;
  live.receive(messageText({ type: 'OFFICE_PROFILE_UPDATED', revision: 2 }));
  live.receive(messageText({ type: 'OFFICE_PROFILE_UPDATED', revision: 1 }));
  assert.equal(notices, 1);
  assert.equal(errors, 0);
  engine.disconnect();
});

test('room movement stays paused until the reconnect full snapshot restores the authority pose', async () => {
  let listener!: RoomTransportListener;
  let socketOpen = false;
  const engine = new MultiplayerEngine({
    open: (bound) => {
      listener = bound;
    },
    send: () => true,
    isOpen: () => socketOpen,
    close: () => {},
  });
  const events: (string | boolean)[] = [];
  const connect = engine.connect(
    { ...player, playerId: player.id, spawnX: 0, spawnZ: 0, spawnYaw: 0 },
    {
      onMovementReadyChange: (ready) => events.push(ready),
      onPositionReset: (pose) => {
        assert.equal(engine.isMovementReady(), false);
        events.push(`reset:${pose.x}`);
      },
      onRoomReconnected: () => events.push('reconnected'),
    },
  );
  const snapshotMetadata = (epoch: string) =>
    listener.receive(
      messageText({
        type: 'ROOM_SNAPSHOT',
        roomId: 'office',
        playerId: player.id,
        epoch,
        sfuHz: 0,
        visibilityRadius: 14,
      }),
    );
  const fullSnapshot = (epoch: string, x: number) => {
    const writer = createWorldWriter();
    writePlayer(writer.state, { ...player, x }, epoch);
    listener.receive(writer.full());
  };

  try {
    assert.equal(engine.isMovementReady(), false);
    socketOpen = true;
    listener.open();
    snapshotMetadata('first');
    assert.equal(engine.isMovementReady(), false);
    fullSnapshot('first', 0);
    await connect;
    assert.equal(engine.isMovementReady(), true);
    socketOpen = false;
    assert.equal(engine.isMovementReady(), false, 'native closing must gate input before the close event');
    engine.tickPresentation(0.016);
    assert.deepEqual(events, [true, false]);
    listener.close(4000);
    assert.equal(engine.isMovementReady(), false);
    socketOpen = true;
    listener.open();
    assert.equal(engine.isMovementReady(), false);
    snapshotMetadata('second');
    assert.equal(engine.isMovementReady(), false);
    fullSnapshot('second', 1.5);
    assert.equal(engine.isMovementReady(), true);
    assert.deepEqual(events, [true, false, 'reset:1.5', true, 'reconnected']);
  } finally {
    engine.disconnect();
  }
});

test('spatial views suppress distant movement and deliver enter and leave in sequence', () => {
  const { state } = createWorldWriter();
  const view = new RoomVisibility();
  const read = createWorldReader();
  const remote = { ...player, id: 'remote', x: 20, sittingChairId: 'chair-1' };
  writePlayer(state, player, 'self');
  writePlayer(state, remote, 'remote');
  writeEntity(state, { ...remote, id: 'pet:remote', ownerId: remote.id, kind: 'pet' });
  const project = () => view.project(state, player.id, 14);
  project();
  const initial = read(view.full()).state;
  assert.equal(initial.players.get(remote.id)?.sittingChairId, 'chair-1');
  assert.equal(initial.players.get(remote.id)?.transform.x, OFFSCREEN_COORDINATE);
  assert.equal(initial.entities.has('pet:remote'), false);
  writePlayer(state, { ...remote, x: 19 }, 'remote', 1);
  project();
  assert.equal(view.patch(), undefined);
  writePlayer(state, { ...remote, x: 12 }, 'remote', 2);
  project();
  const enter = read(view.patch()!).state;
  assert.equal(enter.players.get(remote.id)?.transform.x, 12);
  assert.equal(enter.entities.has('pet:remote'), true);
  writePlayer(state, { ...remote, x: 18 }, 'remote', 3);
  project();
  const leave = read(view.patch()!).state;
  assert.equal(leave.players.get(remote.id)?.transform.x, OFFSCREEN_COORDINATE);
  assert.equal(leave.entities.has('pet:remote'), false);
});

test('world frames ignore duplicate and stale patches and require a rebase after a gap', () => {
  const writer = createWorldWriter();
  const replica = new EntityReplicationAdapter(100);
  writePlayer(writer.state, player, 'first');
  const full = writer.full();
  writer.discard();
  const update = (x: number, sequence: number) => {
    writePlayer(writer.state, { ...player, x }, 'first', sequence);
    const patch = writer.patch();
    writer.discard();
    return patch;
  };
  const one = update(1, 1);
  const two = update(2, 2);
  assert.equal(replica.apply(full).npcEnabled, true);
  assert.throws(() => replica.apply(two), /update is missing/);
  replica.apply(one);
  replica.apply(two);
  replica.apply(two);
  replica.apply(one);
  assert.equal(replica.player(player.id)?.x, 2);
  replica.apply(writer.full());
  assert.equal(replica.players().length, 1);
});

test('delayed SFU visuals cannot replace seat transitions or poses from a new session', () => {
  const writer = createWorldWriter();
  const replica = new EntityReplicationAdapter(100);
  const publish = (snapshot: NetworkPlayerSnapshot, epoch: string, sequence: number, now: number, full = false) => {
    writePlayer(writer.state, snapshot, epoch, sequence);
    replica.apply(full ? writer.full() : writer.patch(), now);
    writer.discard();
  };
  const visual = {
    v: ROOM_PROTOCOL_VERSION,
    epoch: 'session-1',
    sequence: 5,
    streamSequence: 1,
    at: 1200,
    transform: { ...player, x: 1 },
  } as const;
  publish(player, 'session-1', 1, 1000, true);
  assert.equal(replica.acceptVisual(player.id, visual, 1200), 0);
  publish({ ...player, sittingChairId: 'chair-1', x: 1, animation: 'sit' }, 'session-1', 2, 1300);
  assert.equal(replica.player(player.id, 1300)?.animation, 'sit');
  publish({ ...player, x: 1.7 }, 'session-1', 2, 1450);
  assert.equal(
    replica.acceptVisual(player.id, { ...visual, sequence: 6, streamSequence: 2, at: 1300 }, 1500),
    undefined,
  );
  publish(player, 'session-2', 0, 1800);
  assert.equal(replica.acceptVisual(player.id, visual, 1900), undefined);
  assert.equal(replica.player(player.id, 1900)?.x, 0);
});

test('remote pets interpolate checkpoints and discard stale poses after travel or equipment changes', () => {
  const writer = createWorldWriter();
  const replica = new EntityReplicationAdapter(100);
  const id = `pet:${player.id}`;
  const publish = (x: number, petId: string, at: number, full = false) => {
    writePlayer(writer.state, {
      ...player,
      equippedPet: { petId, nickname: 'Companion', accessoryId: null, behavior: 'follow' },
    });
    writeEntity(writer.state, { id, kind: 'pet', ownerId: player.id, itemId: petId, x, y: 0, z: 0, rotationY: 0 });
    replica.apply(full ? writer.full() : writer.patch(), at);
    writer.discard();
  };

  publish(0, 'pet-corgi-gold', 1000, true);
  publish(1, 'pet-corgi-gold', 1200);
  assert.deepEqual(replica.player(player.id, 1200)?.equippedPet?.position, [0.5, 0, 0]);
  publish(7, 'pet-corgi-gold', 1400);
  assert.deepEqual(replica.player(player.id, 1400)?.equippedPet?.position, [7, 0, 0]);
  publish(6.7, 'pet-duck-plush', 1600);
  const switched = replica.player(player.id, 1600)?.equippedPet;
  assert.equal(switched?.petId, 'pet-duck-plush');
  assert.ok(Math.abs((switched?.position?.[0] ?? 0) - 6.7) < 0.001);
  writePlayer(writer.state, { ...player, equippedPet: null });
  writer.state.entities.delete(id);
  replica.apply(writer.patch(), 1800);
  assert.equal(replica.player(player.id, 1800)?.equippedPet, null);
});
