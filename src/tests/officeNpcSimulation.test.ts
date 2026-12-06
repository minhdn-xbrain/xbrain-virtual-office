import assert from 'node:assert/strict';
import test from 'node:test';
import { LocalOfficeSimulation } from '../world/engine/LocalOfficeSimulation';
import { advanceOfficeNpcs, createInitialNpcAgents, reserveNpcChairs } from '../world/engine/officeNpcSimulation';
import { getChannelForZone, sanitizeChatMessage, shouldDeliverChatMessage } from '../modules/social';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import { isPointBlocked } from '../world/engine/navigation';
import { PLAYER_RADIUS } from '../world/engine/movement';

const join = {
  playerId: 'stationary-human',
  nickname: 'Stationary Human',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
  spawnX: OFFICE_MAP_DATA.spawnPoint.x,
  spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
  spawnYaw: OFFICE_MAP_DATA.spawnPoint.rotationY,
};

const makeDemo = () =>
  new LocalOfficeSimulation({
    getChannelForZone,
    sanitizeChatMessage,
    shouldDeliverChatMessage,
    getNpcGiftThankYouLine: () => 'Cảm ơn!',
  });

const poses = (demo: LocalOfficeSimulation) => demo.getRemotePlayers().map(({ x, z }) => [x, z]);

test('the local NPC clock advances without input and is released between room sessions', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const demo = makeDemo();
  let updates = 0;
  demo.connect(join, { onRemotePlayersChange: () => updates++ });
  const initial = poses(demo);
  const advance = (milliseconds: number) => {
    for (let elapsed = 0; elapsed < milliseconds; elapsed += 100) {
      now += 100;
      t.mock.timers.tick(100);
    }
  };
  advance(20_000);
  assert.deepEqual([demo.player()?.x, demo.player()?.z], [join.spawnX, join.spawnZ]);
  assert.ok(poses(demo).filter(([x, z], i) => Math.hypot(x - initial[i][0], z - initial[i][1]) > 0.5).length >= 2);
  assert.ok(demo.getRemotePlayers().some((actor) => actor.animation === 'walk'));

  demo.disconnect();
  const afterClose = updates;
  advance(20_000);
  assert.deepEqual(demo.getRemotePlayers(), []);
  assert.equal(updates, afterClose);

  demo.connect(join);
  advance(20_000);
  const firstReconnect = poses(demo);
  demo.connect(join);
  advance(20_000);
  assert.deepEqual(poses(demo), firstReconnect);
  assert.equal(new Set(demo.getRemotePlayers().map((actor) => actor.id)).size, 4);
  demo.disconnect();
});

test('fixed simulation steps give the same walk at different tick rates and bound catch-up movement', () => {
  const fast = makeDemo();
  const slow = makeDemo();
  fast.connect(join);
  slow.connect(join);
  for (let step = 0; step < 240; step++) {
    for (let frame = 0; frame < 4; frame++) fast.tickSimulation(0.025);
    slow.tickSimulation(0.1);
  }
  assert.deepEqual(poses(fast), poses(slow));
  const before = poses(slow);
  slow.tickSimulation(60);
  assert.ok(poses(slow).every(([x, z], i) => Math.hypot(x - before[i][0], z - before[i][1]) <= 0.75));
  fast.disconnect();
  slow.disconnect();
});

test('restoring NPCs never reserves a chair already occupied by a human', () => {
  const agents = createInitialNpcAgents();
  const npc = agents[0].snapshot;
  const chairId = npc.sittingChairId!;
  const occupied = { [chairId]: join.playerId };
  reserveNpcChairs(agents, occupied);
  assert.equal(occupied[chairId], join.playerId);
  assert.equal(npc.sittingChairId, null);
  assert.equal(npc.animation, 'idle');
  assert.equal(isPointBlocked(npc.x, npc.z, PLAYER_RADIUS, OFFICE_MAP_DATA), false);
});

test('an NPC with an obstructed waypoint stops and backs off before planning again', () => {
  const npc = createInitialNpcAgents()[2];
  npc.state = 'walking';
  npc.stopIndex = 1;
  npc.path = [{ x: npc.snapshot.x + 1, z: npc.snapshot.z }];
  const { x, z } = npc.snapshot;
  const blockedMap = {
    ...OFFICE_MAP_DATA,
    colliders: [{ minX: x + PLAYER_RADIUS, maxX: x + 1, minZ: z - 1, maxZ: z + 1, id: 'obstacle', label: 'Obstacle' }],
  };
  for (let tick = 0; tick < 10; tick++) advanceOfficeNpcs([npc], {}, 0.05, 1000 + tick * 50, undefined, blockedMap);
  assert.equal(npc.state, 'dwelling');
  assert.equal(npc.snapshot.isMoving, false);
  assert.equal(npc.path.length, 0);
  assert.ok(npc.dwellTimer >= 1.8);
});
