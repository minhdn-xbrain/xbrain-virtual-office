import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import { serverMessage, type RoomServerMessage } from '../../shared/multiplayer/protocol/messages';
import type { EconomyCommandResult, OfficeSnapshot } from '../../src/kernel/ports/officeSave';
import type { GameInput, GameSessionView } from '../../src/kernel/types/gameSession';
import { getIsoWeekKey, getLocalDateKey } from '../../src/kernel/types/dateKeys';
import { getDailyHiddenObjects } from '../../src/modules/activities/quests/domain/dailyQuests';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { hashPassword } from '../services/password';

test(
  'local Worker commits verified hidden-object and prospective minigame score evidence',
  { timeout: 45_000 },
  async (t) => {
    const startedAt = performance.now();
    const milestone = (stage: string) => t.diagnostic(`${stage}: ${Math.round(performance.now() - startedAt)}ms`);
    const state = mkdtempSync(join(tmpdir(), 'xbrain-parity-'));
    t.after(() => rmSync(state, { recursive: true, force: true }));
    const wrangler = resolve('node_modules/.bin/wrangler');
    const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
    const run = (args: string[]) => {
      const result = spawnSync(wrangler, args, { env, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message);
    };
    run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state]);
    milestone('local D1 migrated');
    const password = 'local-parity-fixture-password';
    const hash = await hashPassword(password);
    run([
      'd1',
      'execute',
      'DB',
      '--local',
      '--persist-to',
      state,
      '--command',
      `INSERT INTO employee_accounts
      (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at)
      VALUES ('parity', 'parity', 'Parity Fixture', '${hash}', 0, 'minh', 'sky', 1)`,
    ]);
    milestone('local QA actor seeded');
    const server = net.createServer().listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    await new Promise<void>((done) => server.close(() => done()));
    const origin = `http://127.0.0.1:${address.port}`;
    const worker = spawn(
      wrangler,
      [
        'dev',
        '--local',
        '--ip',
        '127.0.0.1',
        '--port',
        String(address.port),
        '--inspector-port',
        '0',
        '--persist-to',
        state,
      ],
      { env, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let log = '';
    worker.stdout.on('data', (value) => {
      log += value;
    });
    worker.stderr.on('data', (value) => {
      log += value;
    });
    const stopped = once(worker, 'exit');
    let socket: WebSocket | undefined;
    t.after(async () => {
      socket?.terminate();
      worker.kill();
      await stopped;
    });

    let healthy = false;
    for (let i = 0; i < 80 && worker.exitCode === null; i++) {
      healthy = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(800) }).then(
        (res) => res.ok,
        () => false,
      );
      if (healthy) break;
      await delay(100);
    }
    assert.ok(healthy, log);
    milestone('loopback Worker ready');
    const login = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'parity', password }),
      signal: AbortSignal.timeout(8_000),
    });
    assert.equal(login.status, 200, await login.text());
    const cookie = login.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(cookie);
    const snapshot = () =>
      fetch(origin + '/api/office/snapshot', {
        headers: { Cookie: cookie },
        signal: AbortSignal.timeout(8_000),
      }).then((res) => res.json() as Promise<OfficeSnapshot>);
    const initial = await snapshot();
    const hidden = getDailyHiddenObjects(initial.profile.collectedHiddenIdsDateKey).find((object) =>
      OFFICE_MAP_DATA.zoneAnchors.some(
        (anchor) => anchor.zoneId === object.zoneId && Math.hypot(anchor.x - object.x, anchor.z - object.z) <= 1.75,
      ),
    );
    assert.ok(hidden);
    const command = (
      idempotencyKey: string,
      type = 'COLLECT_HIDDEN_OBJECT',
      payload: unknown = { hiddenId: hidden.id },
    ) =>
      fetch(origin + '/api/commands', {
        method: 'POST',
        headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: { type, payload, idempotencyKey } }),
        signal: AbortSignal.timeout(8_000),
      }).then(async (res) => ({
        status: res.status,
        ...(await res.json<{ result?: EconomyCommandResult; error?: { code: string } }>()),
      }));
    assert.equal((await command('outside', 'COLLECT_HIDDEN_OBJECT', { hiddenId: hidden.id, x: hidden.x })).status, 400);
    assert.equal((await command('collect')).error?.code, 'EVIDENCE_REQUIRED');
    assert.equal((await command('mint', 'CLAIM_REWARD', { amount: 1000000 })).error?.code, 'COMMAND_UNAVAILABLE');

    const room = (socket = new WebSocket(origin.replace('http', 'ws') + '/api/rooms/office/ws', {
      headers: { Cookie: cookie, Origin: origin },
    }));
    const send = (message: object) => room.send(JSON.stringify({ v: ROOM_PROTOCOL_VERSION, ...message }));
    const messages: RoomServerMessage[] = [];
    room.on('message', (data, binary) => {
      if (!binary) messages.push(serverMessage.parse(JSON.parse(data.toString())));
    });
    const waitFor = async (type: RoomServerMessage['type']) => {
      for (let i = 0; i < 100; i++) {
        const message = messages.find((entry) => entry.type === type);
        if (message) return message;
        await delay(25);
      }
      assert.fail(`Missing ${type}\n${log}`);
    };
    await once(room, 'open', { signal: AbortSignal.timeout(8_000) });
    send({ type: 'JOIN_ROOM', profile: { avatarPresetId: 'minh', clothingColorId: 'sky' } });
    await waitFor('ROOM_SNAPSHOT');
    send({ type: 'TRAVEL', target: { zoneId: hidden.zoneId } });
    const travel = await waitFor('TRAVEL_RESULT');
    assert.ok(travel.type === 'TRAVEL_RESULT' && travel.accepted);
    const responses = await Promise.all([command('collect'), command('collect'), command('alternate')]);
    const committed = responses.filter(({ result }) => result?.ok && !result.deduplicated);
    assert.equal(committed.length, 1, JSON.stringify(responses));
    assert.equal(committed[0].result?.coinsDelta, 25);
    const winningKey = committed[0] === responses[2] ? 'alternate' : 'collect';

    room.terminate();
    const recovered = await command(winningKey);
    assert.equal(recovered.result?.deduplicated, true, JSON.stringify(recovered));
    assert.equal(recovered.result?.coinsDelta, 25);
    assert.equal(
      (await command(winningKey, 'COLLECT_HIDDEN_OBJECT', { hiddenId: 'hidden-2026-01-01-1' })).error?.code,
      'IDEMPOTENCY_CONFLICT',
    );
    const final = await snapshot();
    assert.equal(final.profile.collectedHiddenIdsDateKey, initial.profile.collectedHiddenIdsDateKey);
    assert.deepEqual(final.profile.collectedHiddenIds, [hidden.id]);
    assert.equal(final.profile.walletBalance, initial.profile.walletBalance + 25);
    const hiddenRewards = final.profile.transactions.filter(({ source }) => source === 'hidden_object');
    assert.deepEqual(
      hiddenRewards.map(({ type, amount }) => [type, amount]),
      [['earn', 25]],
    );
    milestone('hidden proof committed and duplicate handled');

    // Play one genuine zero-score round. Start in a direction that cannot meet the visible food and
    // then let Worker time advance until it supplies the completed proof, rather than submitting a score.
    assert.equal(final.world.leaderboardPeriods, undefined, 'legacy office JSON need not have a period field');
    const gameCall = async (path: string, body: object) => {
      const res = await fetch(origin + '/api/minigames/' + path, {
        method: 'POST',
        headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8_000),
      });
      assert.ok(res.ok, 'Local authoritative minigame request must succeed');
      return (await res.json<{ game: GameSessionView }>()).game;
    };
    let game = await gameCall('start', { gameId: 'snake', key: 'period-zero-snake' });
    assert.equal(game.gameId, 'snake');
    if (game.gameId !== 'snake') assert.fail('Wrong game');
    const head = game.state.snake[0];
    const direction = game.state.food.x === head.x && game.state.food.y < head.y ? 'down' : 'up';
    const play = (input: GameInput) => gameCall('play', { id: game.id, sequence: game.sequence, input });
    const ticksToWall = direction === 'up' ? head.y + 1 : game.state.height - head.y;
    game = await play({ type: direction });
    // Authority advances every 155ms and catches up on poll. Wait for the route to the wall
    // rather than hitting the local D1 for every intermediate step under concurrent test load.
    await delay(ticksToWall * 165);
    game = await play({ type: 'poll' });
    for (let i = 0; i < 2 && !game.result; i++) {
      await delay(165);
      game = await play({ type: 'poll' });
    }
    assert.equal(game.result?.score, 0);
    milestone('zero-score game proof completed');
    const submit = await command('period-zero', 'SUBMIT_GAME_SCORE', { sessionId: game.id });
    assert.equal(submit.result?.ok, true);
    assert.equal(submit.result?.coinsDelta, 0);
    const ranked = await snapshot();
    const periods = ranked.world.leaderboardPeriods;
    assert.ok(periods);
    assert.equal(periods.today.key, getLocalDateKey(periods.trackedFrom, ranked.timeZone));
    assert.equal(periods.week.key, getIsoWeekKey(periods.trackedFrom, ranked.timeZone));
    assert.deepEqual(periods.today.boards.snake, ranked.world.leaderboards.snake);
    assert.deepEqual(periods.week.boards.snake, ranked.world.leaderboards.snake);
    assert.ok(periods.today.boards.snake.some((entry) => entry.playerId === 'parity' && entry.score === 0));
    assert.equal(ranked.profile.walletBalance, final.profile.walletBalance);
    assert.deepEqual(ranked.profile.transactions, final.profile.transactions);
    assert.equal(
      (await command('period-zero', 'SUBMIT_GAME_SCORE', { sessionId: game.id })).result?.deduplicated,
      true,
    );
    assert.equal(
      (await command('period-replay', 'SUBMIT_GAME_SCORE', { sessionId: game.id })).error?.code,
      'ENTITLEMENT_CONSUMED',
    );
    assert.deepEqual((await snapshot()).world.leaderboardPeriods, periods);
    milestone('both period buckets persisted and duplicate handled');

    const visitor = await fetch(origin + '/api/auth/guest', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: 'Period Viewer', avatarPresetId: 'minh', clothingColorId: 'sky' }),
      signal: AbortSignal.timeout(8_000),
    });
    assert.ok(visitor.ok);
    const visitorCookie = visitor.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(visitorCookie);
    const publicSnapshot = await fetch(origin + '/api/office/snapshot', {
      headers: { Cookie: visitorCookie },
      signal: AbortSignal.timeout(8_000),
    });
    assert.ok(publicSnapshot.ok);
    assert.deepEqual((await publicSnapshot.json<OfficeSnapshot>()).world.leaderboardPeriods, periods);
    const denied = await fetch(origin + '/api/commands', {
      method: 'POST',
      headers: { Origin: origin, Cookie: visitorCookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        command: { type: 'SUBMIT_GAME_SCORE', idempotencyKey: 'visit-submit', payload: { sessionId: game.id } },
      }),
      signal: AbortSignal.timeout(8_000),
    });
    assert.equal(denied.status, 403);
    assert.deepEqual((await snapshot()).world.leaderboardPeriods, periods);
    milestone('Guest visibility and write denial confirmed');
  },
);
