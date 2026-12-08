import assert from 'node:assert/strict';
import test from 'node:test';
import { messageText, type RoomCommand } from '../../shared/multiplayer/protocol/messages';
import { createWorldWriter, writePlayer } from '../../shared/multiplayer/schema/WorldState';
import type { RoomTransportListener } from '../kernel/ports/MultiplayerTransportPort';
import type { NetworkPlayerSnapshot } from '../kernel/types/world';
import { MultiplayerEngine } from '../multiplayer/MultiplayerEngine';

const player: NetworkPlayerSnapshot = {
  id: 'player',
  nickname: 'Player',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
  x: 12,
  y: 0,
  z: 9.5,
  rotationY: 0,
  sittingChairId: null,
  emote: null,
};

test('quick zone changes retain the latest destination without sending into the server cooldown', async () => {
  let listener!: RoomTransportListener;
  let now = 1000;
  const clock = Date.now;
  Date.now = () => now;
  const sent: RoomCommand[] = [];
  const pending: (string | null)[] = [];
  const errors: string[] = [];
  const resets: number[] = [];
  const engine = new MultiplayerEngine({
    open: (bound) => {
      listener = bound;
    },
    send: (command) => {
      sent.push(command);
      return true;
    },
    close: () => {},
  });
  const destinations = () => sent.filter((command) => command.type === 'TRAVEL').map((command) => command.target);
  const arrive = (x: number) =>
    listener.receive(messageText({ type: 'TRAVEL_RESULT', accepted: true, transform: { ...player, x } }));
  const enter = async (epoch: string) => {
    listener.open();
    listener.receive(
      messageText({
        type: 'ROOM_SNAPSHOT',
        roomId: 'office',
        playerId: player.id,
        epoch,
        visibilityRadius: 14,
        sfuHz: 0,
      }),
    );
    const writer = createWorldWriter();
    writePlayer(writer.state, player, epoch);
    listener.receive(writer.full());
  };
  try {
    const joined = engine.connect(
      { ...player, playerId: player.id, spawnX: 12, spawnZ: 9.5, spawnYaw: 0 },
      {
        onZoneTravelChange: (zone) => pending.push(zone),
        onNetworkError: (code) => errors.push(code),
        onPositionReset: (transform) => resets.push(transform.x),
      },
    );
    await enter('one');
    await joined;

    assert.equal(engine.requestTravel({ zoneId: 'A02' }), true);
    // While the request is still in flight, reselecting A02 supersedes the queued A05.
    assert.equal(engine.requestTravel({ zoneId: 'A05' }), true);
    assert.equal(engine.requestTravel({ zoneId: 'A02' }), true);
    assert.deepEqual(destinations(), [{ zoneId: 'A02' }]);
    now += 20;
    arrive(3);
    assert.deepEqual(resets, [3]);
    // Red: this historically emits a second TRAVEL inside the server's 500ms lock.
    assert.equal(engine.requestTravel({ zoneId: 'A03' }), true);
    assert.deepEqual(destinations(), [{ zoneId: 'A02' }]);
    assert.equal(engine.requestTravel({ zoneId: 'A04' }), true);
    now += 499;
    engine.tickPresentation(0.016);
    assert.deepEqual(destinations(), [{ zoneId: 'A02' }]);
    now++;
    engine.tickPresentation(0.016);
    assert.deepEqual(destinations(), [{ zoneId: 'A02' }, { zoneId: 'A04' }]);
    assert.equal(engine.requestTravel({ deskId: 'desk-fixture' }), false, 'desk actions are never silently queued');

    // A queued target from the older room socket must not resume after a full resync.
    assert.equal(engine.requestTravel({ zoneId: 'A05' }), true);
    listener.close(4000);
    await enter('two');
    now += 1000;
    engine.tickPresentation(0.016);
    arrive(99); // Any unmatched result is stale after the new authoritative snapshot.
    assert.deepEqual(destinations(), [{ zoneId: 'A02' }, { zoneId: 'A04' }]);
    assert.deepEqual(resets, [3, 12]);
    assert.deepEqual(pending, ['A02', 'A05', 'A02', null, 'A03', 'A04', 'A05', null]);
    assert.deepEqual(errors, []);
  } finally {
    engine.disconnect();
    Date.now = clock;
  }
});
