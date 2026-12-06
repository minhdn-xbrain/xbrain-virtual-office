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
import { getDailyHiddenObjects } from '../../src/modules/activities/quests/domain/dailyQuests';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { hashPassword } from '../services/password';

test(
  'local Worker verifies a room interaction and commits one hidden-object ledger entry',
  { timeout: 45_000 },
  async (t) => {
    const state = mkdtempSync(join(tmpdir(), 'xbrain-parity-'));
    t.after(() => rmSync(state, { recursive: true, force: true }));
    const wrangler = resolve('node_modules/.bin/wrangler');
    const env = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
    const run = (args: string[]) => {
      const result = spawnSync(wrangler, args, { env, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr || result.stdout || result.error?.message);
    };
    run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state]);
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
    const login = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'parity', password }),
    });
    assert.equal(login.status, 200, await login.text());
    const cookie = login.headers.get('Set-Cookie')?.split(';')[0];
    assert.ok(cookie);
    const snapshot = () =>
      fetch(origin + '/api/office/snapshot', { headers: { Cookie: cookie } }).then(
        (res) => res.json() as Promise<OfficeSnapshot>,
      );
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
    await once(room, 'open');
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
    assert.equal(final.profile.walletBalance, initial.profile.walletBalance + 25);
    assert.equal(final.profile.transactions.filter(({ source }) => source === 'hidden_object').length, 1);
  },
);
