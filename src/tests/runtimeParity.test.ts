import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocalOfficePersistence } from '../app/localPersistence';
import { LogicalOperations } from '../app/logicalOperations';
import { runtimeCommandPolicies } from '../../shared/office/runtimeCommandPolicy';
import { getLocalDateKey, getIsoWeekKey } from '../kernel/types/dateKeys';
import type { EconomyCommandEnvelope } from '../kernel/ports/officeSave';
import { getDailyHiddenObjects } from '../modules/activities/quests/domain/dailyQuests';
import { advanceGame, createGameSession, projectGame } from '../modules/activities/minigames/domain/gameSession';
import { parseCommandIntent } from '../../worker/services/commandIntent';
import { SCHEMA_VERSION } from '../kernel/ports/officeSave';
import { WORLD_STORAGE_KEY } from '../infrastructure/persistence/storageSchema';

const marbleDate = Array.from({ length: 10 }, (_, day) => Date.UTC(2026, 11, day + 1)).find((at) =>
  getDailyHiddenObjects(getLocalDateKey(at)).some((object) => object.nameVi === 'Quân cờ Cẩm thạch'),
)!;
const marble = getDailyHiddenObjects(getLocalDateKey(marbleDate)).find(
  (object) => object.nameVi === 'Quân cờ Cẩm thạch',
)!;

function memoryStorage() {
  const storage = new Map<string, string>();
  return {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: (key: string) => {
      storage.delete(key);
    },
  };
}

test('local office opens with defaults when the saved commit has malformed JSON or an invalid shape', async () => {
  const key = `${WORLD_STORAGE_KEY}.commit`;
  const clock = { now: () => marbleDate };
  const baseline = await createLocalOfficePersistence({ storage: memoryStorage(), clock }).loadSnapshot('guest:alice');
  const validEnvelope = { schemaVersion: SCHEMA_VERSION, revision: 7, players: {}, receipts: {}, entitlements: {} };
  for (const raw of [
    '{',
    JSON.stringify({ ...validEnvelope, receipts: [] }),
    JSON.stringify({ ...validEnvelope, world: { schemaVersion: SCHEMA_VERSION } }),
  ]) {
    const storage = memoryStorage();
    storage.setItem(key, raw);
    const adapter = createLocalOfficePersistence({ storage, clock });
    const snapshot = await adapter.loadSnapshot('guest:alice');
    assert.deepEqual(snapshot.profile, baseline.profile);
    assert.deepEqual(snapshot.world, baseline.world);
    assert.equal(snapshot.revision, 0);
    assert.equal(storage.getItem(key), raw, 'start-up must not overwrite the malformed commit');

    await adapter.saveOfficeWorldState({ ...snapshot.world, announcementMessage: 'Recovered office' });
    const reloaded = await createLocalOfficePersistence({ storage, clock }).loadSnapshot('guest:alice');
    assert.equal(reloaded.world.announcementMessage, 'Recovered office');
    assert.equal(reloaded.revision, 1);
  }
});

test('hidden-object evidence gates a 25 OC commit and its receipt survives storage reload', async () => {
  const storage = memoryStorage();
  const clock = { now: () => marbleDate };
  let near = false;
  const position = () => (near ? { x: marble.x, z: marble.z, y: 0 } : null);
  const adapter = createLocalOfficePersistence({ storage, clock, position });
  const command: EconomyCommandEnvelope<'COLLECT_HIDDEN_OBJECT'> = {
    type: 'COLLECT_HIDDEN_OBJECT',
    playerId: 'alice',
    payload: { hiddenId: marble.id },
    idempotencyKey: 'marble',
    clientTimestamp: 1,
  };
  const initial = await adapter.loadPlayerProfile('alice');
  const invalid = await adapter.submitCommand(command);
  assert.equal(invalid.errorCode, 'EVIDENCE_REQUIRED');
  assert.equal(invalid.profile.walletBalance, initial.walletBalance);
  near = true;
  const [commit, same, different] = await Promise.all([
    adapter.submitCommand(command),
    adapter.submitCommand(command),
    adapter.submitCommand({ ...command, idempotencyKey: 'marble-again' }),
  ]);
  assert.equal(commit.coinsDelta, 25);
  assert.equal(same.deduplicated, true);
  assert.equal(different.errorCode, 'ENTITLEMENT_CONSUMED');
  const reloaded = createLocalOfficePersistence({ storage, clock });
  const recovered = await reloaded.submitCommand(command);
  assert.equal(recovered.deduplicated, true);
  assert.equal(recovered.coinsDelta, 25);
  assert.equal(recovered.profile.walletBalance, initial.walletBalance + 25);
  assert.equal(recovered.profile.transactions.filter(({ source }) => source === 'hidden_object').length, 1);
  assert.equal(recovered.profile.stats.hiddenObjectsFound, 1);
  const conflict = await reloaded.submitCommand({ ...command, payload: { hiddenId: 'different' } });
  assert.equal(conflict.errorCode, 'IDEMPOTENCY_CONFLICT');
});

test('community claims are independent and the next business week resets progress', async () => {
  let now = Date.UTC(2026, 11, 6, 16, 59);
  const adapter = createLocalOfficePersistence({ storage: memoryStorage(), clock: { now: () => now } });
  const world = await adapter.loadOfficeWorldState();
  await adapter.saveOfficeWorldState({
    ...world,
    communityGoal: { ...world.communityGoal, currentCount: world.communityGoal.targetCount },
  });
  const claim = (playerId: string, key: string) =>
    adapter.submitCommand({
      type: 'CLAIM_COMMUNITY_GOAL',
      idempotencyKey: key,
      playerId,
      clientTimestamp: 0,
      payload: {},
    });
  const [alice, bob] = await Promise.all([claim('alice', 'weekly'), claim('bob', 'weekly')]);
  assert.equal(alice.coinsDelta, world.communityGoal.bonusOc);
  assert.equal(bob.coinsDelta, world.communityGoal.bonusOc);
  assert.equal(alice.profile.communityClaimWeek, bob.profile.communityClaimWeek);
  assert.equal(alice.world.communityGoal.claimedByPlayer, false);
  assert.equal((await claim('alice', 'second')).ok, false);
  now += 60_000;
  assert.equal((await adapter.loadOfficeWorldState()).communityGoal.currentCount, 0);
  assert.equal((await claim('alice', 'next-week')).ok, false);
});

test('runtime policies reject public minting and forged activity or score payloads', async () => {
  for (const [type, policy] of Object.entries(runtimeCommandPolicies)) {
    assert.ok(policy.local && policy.cloudflare && policy.permissions.length, `Missing runtime policy for ${type}`);
  }
  for (const type of ['CLAIM_REWARD', 'RECORD_ACTIVITY_EVENT'] as const) {
    assert.equal(runtimeCommandPolicies[type].local, 'internal-only');
    assert.equal(runtimeCommandPolicies[type].cloudflare, 'internal-only');
    assert.throws(
      () =>
        parseCommandIntent({
          command: { type, idempotencyKey: 'forged', payload: { amount: 1_000_000, kind: 'friendly' } },
        }),
      { code: 'COMMAND_UNAVAILABLE' },
    );
  }
  assert.equal(runtimeCommandPolicies.SUBMIT_GAME_SCORE.local, 'evidence-required');
  assert.equal(runtimeCommandPolicies.SUBMIT_GAME_SCORE.cloudflare, 'evidence-required');
  assert.throws(() =>
    parseCommandIntent({
      command: {
        type: 'SUBMIT_GAME_SCORE',
        idempotencyKey: 'fake',
        payload: { proof: { gameId: 'snake', score: 99999 } },
      },
    }),
  );
  const adapter = createLocalOfficePersistence({ storage: memoryStorage() });
  assert.equal(
    (
      await adapter.submitCommand({
        type: 'CLAIM_REWARD',
        playerId: 'alice',
        clientTimestamp: 0,
        idempotencyKey: 'mint',
        payload: { amount: 1_000_000, source: 'initial_grant', labelVi: 'Fake' },
      })
    ).errorCode,
    'COMMAND_UNAVAILABLE',
  );
});

test('shared office time follows the configured midnight even across an ISO-week boundary', () => {
  const before = Date.UTC(2026, 11, 6, 16, 59, 59);
  assert.equal(getLocalDateKey(before), '2026-12-06');
  assert.equal(getLocalDateKey(before + 1_000), '2026-12-07');
  assert.notEqual(getIsoWeekKey(before), getIsoWeekKey(before + 1_000));
  assert.equal(getLocalDateKey(before + 1_000, 'UTC'), '2026-12-06');
});

test('logical operation dispatch and terminal notification happen once', async () => {
  const operations = new LogicalOperations();
  let dispatches = 0;
  let notices = 0;
  const run = () =>
    operations.run('alice:collect:marble', async () => {
      dispatches++;
      operations.terminal('collect:marble:committed', () => {
        notices++;
      });
      return 25;
    });
  assert.deepEqual(await Promise.all([run(), run()]), [25, 25]);
  operations.terminal('collect:marble:committed', () => {
    notices++;
  });
  assert.equal(dispatches, 1);
  assert.equal(notices, 1);
});

test('memory projection conceals the deck and pacing is enforced by the game engine', () => {
  const random = () => 0.4;
  const game = createGameSession('memory', 1_000, 'memory', random);
  const initial = projectGame(game);
  assert.equal(initial.gameId, 'memory');
  if (initial.gameId !== 'memory') return;
  assert.ok(initial.state.cards.every((card) => !card.pairId && !card.labelVi));
  const move = advanceGame(game, { type: 'card', index: 0 }, 1_500, random)!;
  assert.equal(move.sequence, 1);
  assert.equal(advanceGame(move, { type: 'card', index: 1 }, 1_510, random), move);
  const view = projectGame(move);
  assert.equal(view.gameId, 'memory');
  if (view.gameId === 'memory') assert.equal(view.state.cards.filter(({ labelVi }) => labelVi).length, 1);
});

test('a completed authoritative minigame can be claimed once after a local restart', async () => {
  let now = marbleDate;
  const clock = { now: () => now };
  const storage = memoryStorage();
  const options = { storage, clock, currentActorId: () => 'alice' };
  const adapter = createLocalOfficePersistence(options);
  const practice = await adapter.startGame('alice', 'gomoku', 'gomoku-start');
  let game = practice;
  while (!game.result) {
    assert.equal(game.gameId, 'gomoku');
    if (game.gameId !== 'gomoku') assert.fail('Wrong game');
    const row = game.state.board.findIndex((cells) => cells.includes(0));
    const col = game.state.board[row].indexOf(0);
    now += 230;
    game = await adapter.playGame('alice', game.id, game.sequence, { type: 'cell', row, col });
  }
  const reloaded = createLocalOfficePersistence(options);
  assert.equal((await reloaded.startGame('alice', 'gomoku', 'gomoku-start')).id, game.id);
  const command = {
    type: 'SUBMIT_GAME_SCORE' as const,
    idempotencyKey: 'gomoku-claim',
    payload: { sessionId: game.id },
    playerId: 'alice',
    clientTimestamp: 0,
  };
  const committed = await reloaded.submitCommand(command);
  assert.equal(committed.ok, true);
  assert.equal(committed.profile.stats.gamesPlayed, 1);
  assert.equal(
    committed.world.leaderboards.gomoku.find(({ playerId }) => playerId === 'alice')?.score,
    game.result.score,
  );
  const periods = committed.world.leaderboardPeriods;
  assert.ok(periods);
  assert.equal(periods.today.boards.gomoku.find(({ playerId }) => playerId === 'alice')?.score, game.result.score);
  assert.equal(periods.week.boards.gomoku.find(({ playerId }) => playerId === 'alice')?.score, game.result.score);
  assert.deepEqual(
    (await createLocalOfficePersistence(options).loadOfficeWorldState('alice')).leaderboardPeriods,
    periods,
  );
  assert.equal((await reloaded.submitCommand(command)).deduplicated, true);
  assert.equal(
    (await reloaded.submitCommand({ ...command, idempotencyKey: 'gomoku-repeat' })).errorCode,
    'ENTITLEMENT_CONSUMED',
  );
  assert.equal((await reloaded.loadPlayerProfile('alice')).stats.gamesPlayed, 1);
  assert.deepEqual((await reloaded.loadOfficeWorldState('alice')).leaderboardPeriods, periods);
});
