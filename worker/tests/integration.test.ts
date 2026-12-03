import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import WebSocket from 'ws';
import { serverMessage, type RoomServerMessage } from '../../src/infrastructure/cloudflare/network/roomProtocol';
import type { SessionUser } from '../../src/kernel/types/identity';
import type { EconomyCommandResult, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import { getCatalogItemById } from '../../src/modules/inventory';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';

interface TestApiBody {
  error: { code: string };
  user: SessionUser;
  employees: SessionUser[];
  world: OfficeWorldState;
  profile: PlayerProfileState;
  result: EconomyCommandResult;
}

const wrangler = resolve('node_modules/.bin/wrangler');
const bindings = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
const bootstrapSecret = 'local-test-secret-for-wrangler-integration-only';
const avatar = { avatarPresetId: 'minh', clothingColorId: 'sky' };
const admin = {
  ...avatar, username: 'admin-integration', displayName: 'Office Admin',
  password: 'integration-only-long-password',
};

async function nextPort(): Promise<number> {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

type Envelope<K extends RoomServerMessage['type']> = Extract<RoomServerMessage, { type: K }>;

class RoomSocket {
  readonly socket: WebSocket;
  readonly messages: RoomServerMessage[] = [];
  readonly close: Promise<number>;
  constructor(origin: string, cookie: string) {
    const url = origin.replace(/^http/, 'ws') + '/api/rooms/office/ws';
    this.socket = new WebSocket(url, { headers: { Cookie: cookie, Origin: origin } });
    this.socket.on('message', (data) => this.messages.push(serverMessage.parse(JSON.parse(data.toString()))));
    this.close = new Promise((resolve) => this.socket.once('close', resolve));
  }

  async join() {
    await once(this.socket, 'open');
    this.send({ type: 'JOIN_ROOM', profile: avatar, playerId: 'client-chosen-id', roles: ['admin'] });
    return this.next('ROOM_SNAPSHOT');
  }

  send(payload: Record<string, unknown>) {
    this.socket.send(JSON.stringify({ v: 1, ...payload }));
  }

  async next<K extends RoomServerMessage['type']>(type: K): Promise<Envelope<K>> {
    for (let attempt = 0; attempt < 160; attempt++) {
      const index = this.messages.findIndex((message) => message.type === type);
      if (index >= 0) return this.messages.splice(index, 1)[0] as Envelope<K>;
      await delay(25);
    }
    throw new Error(`Timed out waiting for ${type}. Seen: ${this.messages.map((entry) => entry.type)}`);
  }
}

test('Local Wrangler serves static assets and runs D1, authentication, and real office WebSockets', { timeout: 60_000 }, async (t) => {
  assert.ok(existsSync('dist/index.html'), 'Run bun run build:cloudflare before the Wrangler integration test.');
  const state = mkdtempSync(join(tmpdir(), 'xbrain-worker-'));
  const migrations = spawnSync(wrangler, [
    'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state,
  ], { env: bindings, encoding: 'utf8' });
  if (migrations.status !== 0) {
    rmSync(state, { recursive: true, force: true });
    assert.fail(migrations.stderr || migrations.stdout);
  }
  const origin = `http://127.0.0.1:${await nextPort()}`;
  const worker = spawn(wrangler, [
    'dev', '--local', '--ip', '127.0.0.1', '--port', new URL(origin).port,
    '--persist-to', state, '--var', `FIRST_ADMIN_SECRET:${bootstrapSecret}`, '--log-level', 'debug',
  ], { env: bindings, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  worker.stdout.on('data', (chunk) => { log += chunk; });
  worker.stderr.on('data', (chunk) => { log += chunk; });
  const stopped = once(worker, 'exit');
  const sockets: RoomSocket[] = [];
  t.after(async () => {
    for (const { socket } of sockets) socket.terminate();
    worker.kill();
    await stopped;
    rmSync(state, { recursive: true, force: true });
  });

  async function api(path: string, options: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}) {
    const request = await fetch(origin + path, {
      method: options.method ?? 'GET', redirect: 'manual',
      headers: {
        Origin: origin,
        ...(options.cookie ? { Cookie: options.cookie } : {}),
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: AbortSignal.timeout(10_000),
    });
    assert.match(request.headers.get('Content-Type') ?? '', /application\/json/, await request.clone().text());
    const data = await request.json<TestApiBody>();
    return { status: request.status, data, headers: request.headers };
  }

  function cookie(response: { headers: Headers }): string {
    const header = response.headers.get('Set-Cookie');
    assert.ok(header);
    assert.match(header, /HttpOnly.*SameSite=Strict/);
    return header.split(';')[0];
  }

  let health: Awaited<ReturnType<typeof api>> | undefined;
  for (let attempt = 0; attempt < 100 && worker.exitCode === null; attempt++) {
    try {
      health = await api('/api/health');
      if (health.status === 200) break;
    } catch {
      // Wrangler is still starting.
    }
    await delay(100);
  }
  assert.deepEqual(health?.data, { ok: true }, log);

  const root = await fetch(origin);
  const html = await root.text();
  assert.equal(root.status, 200);
  assert.match(html, /id="root"/);
  const asset = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset);
  const js = await fetch(origin + asset);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('Content-Type') ?? '', /javascript/);
  await js.body?.cancel();
  assert.equal((await fetch(origin + '/office/view', { headers: { 'Sec-Fetch-Mode': 'navigate' } })).status, 200);
  assert.equal((await fetch(origin + '/assets/manifest/v1.json')).status, 200);
  assert.deepEqual((await api('/api/unrecognized')).data.error.code, 'NOT_FOUND');
  assert.deepEqual((await api('/api/auth/session')).data, { user: null });
  assert.equal((await api('/api/office/world')).status, 401);
  assert.equal((await api('/api/rooms/office/ws')).status, 426);
  for (const id of ['main', 'unknown', 'other']) {
    const response = await api(`/api/rooms/${id}/ws`);
    assert.equal(response.status, 404);
    assert.equal(response.data.error.code, 'ROOM_NOT_FOUND');
  }

  assert.equal((await api('/api/auth/guest', { method: 'POST', body: {} })).status, 400);
  assert.equal((await api('/api/auth/guest', {
    method: 'POST', body: { ...avatar, displayName: 'Guest' }, headers: { Origin: 'https://other.example' },
  })).status, 403);
  const bootstrapOptions = {
    method: 'POST', body: admin, headers: { Authorization: `Bearer ${bootstrapSecret}` },
  };
  const provisioned = await api('/api/auth/bootstrap-admin', bootstrapOptions);
  assert.equal(provisioned.status, 201, log);
  assert.equal((await api('/api/auth/bootstrap-admin', bootstrapOptions)).status, 409);

  const storedPassword = spawnSync(wrangler, [
    'd1', 'execute', 'DB', '--local', '--persist-to', state, '--json',
    '--command', 'SELECT password_hash FROM employee_accounts',
  ], { env: bindings, encoding: 'utf8' });
  assert.equal(storedPassword.status, 0, storedPassword.stderr || storedPassword.stdout);
  const [{ results: [account] }] = JSON.parse(storedPassword.stdout);
  assert.match(account.password_hash, /^pbkdf2-sha256:100000:[a-f0-9]{32}:[a-f0-9]{64}$/);

  const unknownLogin = await api('/api/auth/login', {
    method: 'POST', body: { ...admin, username: 'unknown-integration' },
  });
  assert.equal(unknownLogin.status, 401, log);
  assert.equal(unknownLogin.data.error.code, 'INVALID_CREDENTIALS');
  assert.equal(unknownLogin.headers.get('Set-Cookie'), null);

  const invalidLogin = await api('/api/auth/login', { method: 'POST', body: { ...admin, password: 'invalid' } });
  assert.equal(invalidLogin.status, 401, log);
  assert.deepEqual(invalidLogin.data, unknownLogin.data);
  const employee = await api('/api/auth/login', { method: 'POST', body: admin });
  assert.equal(employee.status, 200, log);
  assert.equal(employee.data.user.username, admin.username);
  assert.deepEqual(employee.data.user.roles, ['employee', 'admin']);
  const adminCookie = cookie(employee);
  assert.equal((await api('/api/admin/employees', { cookie: adminCookie })).data.employees.length, 1);

  const guestResult = await api('/api/auth/guest', { method: 'POST', body: { ...avatar, displayName: 'Guest One' } });
  assert.equal(guestResult.status, 200, log);
  const guest = cookie(guestResult);
  assert.equal((await api('/api/auth/session', { cookie: guest })).data.user.id, guestResult.data.user.id);
  assert.equal((await api('/api/admin/employees', { cookie: guest })).status, 403);
  assert.equal((await api('/api/players/me/profile', { cookie: guest })).data.profile.walletBalance, 0);
  assert.equal((await api('/api/office/world', { cookie: guest })).status, 200);
  assert.equal((await api('/api/office/world', { method: 'PATCH', body: { guestAccessEnabled: false }, cookie: guest })).status, 403);

  const initialProfile = (await api('/api/players/me/profile', { cookie: adminCookie })).data.profile;
  assert.equal(initialProfile.playerId, employee.data.user.id);
  const itemId = 'gift-iced-milk-coffee';
  const purchase = { type: 'PURCHASE_ITEM', payload: { itemId, amount: 0 } };
  function command(key: string, value: typeof purchase | { type: string; payload: object }, session = adminCookie) {
    return api('/api/commands', { method: 'POST', cookie: session, body: {
      command: { ...value, idempotencyKey: key, playerId: 'client-chosen-id', clientTimestamp: 1 },
    } });
  }
  assert.equal((await command('guest-purchase', purchase, guest)).status, 403);
  assert.equal((await command('reward', { type: 'CLAIM_REWARD', payload: { amount: 1_000_000 } })).status, 422);
  const concurrent = await Promise.all([command('purchase', purchase), command('purchase', purchase)]);
  assert.deepEqual(concurrent.map(({ status }) => status), [200, 200], log);
  assert.equal(concurrent.filter(({ data }) => data.result.deduplicated === true).length, 1);
  assert.equal((await command('purchase', { type: 'EQUIP_ITEM', payload: { itemId } })).status, 409);
  const concurrentDifferent = await Promise.all([command('purchase-2', purchase), command('purchase-3', purchase)]);
  assert.deepEqual(concurrentDifferent.map(({ status }) => status), [200, 200], log);
  const updated = (await api('/api/players/me/profile', { cookie: adminCookie })).data.profile;
  assert.equal(updated.walletBalance, initialProfile.walletBalance - 3 * getCatalogItemById(itemId)!.price);
  assert.equal(updated.inventory.find((item) => item.itemId === itemId)?.quantity, 4);
  assert.ok(updated.transactions[0].createdAt > 1);

  const settings = await api('/api/office/world', { method: 'PATCH', cookie: adminCookie, body: {
    guestAccessEnabled: true, announcementMessage: 'Cloudflare integration',
    auditEntry: { actorId: 'forged', timestamp: 1 },
  } });
  assert.equal(settings.status, 200, log);
  const world = (await api('/api/office/world', { cookie: adminCookie })).data.world;
  assert.equal(world.announcementMessage, 'Cloudflare integration');
  assert.equal(world.auditLogs.at(-1)?.actorId, employee.data.user.id);
  assert.deepEqual((await api('/api/office/world', { cookie: guest })).data.world.auditLogs, []);

  const first = new RoomSocket(origin, adminCookie);
  const second = new RoomSocket(origin, guest);
  sockets.push(first, second);
  const [firstJoined, secondJoined] = await Promise.all([first.join(), second.join()]);
  assert.equal(firstJoined.playerId, employee.data.user.id);
  assert.equal(secondJoined.playerId, guestResult.data.user.id);
  const initialCounts = [firstJoined.onlineCount, secondJoined.onlineCount];
  assert.ok(initialCounts.includes(2));
  const earlier = firstJoined.onlineCount === 1 ? first : second;
  assert.equal((await earlier.next('PLAYER_JOINED')).player.id, earlier === first ? secondJoined.playerId : firstJoined.playerId);
  assert.equal((await earlier.next('ONLINE_COUNT')).count, 2);

  const spawnPoint = OFFICE_MAP_DATA.spawnPoint;
  first.send({ type: 'PLAYER_TRANSFORM', transform: { ...spawnPoint, x: 1000, y: 0 } });
  assert.equal((await first.next('ERROR')).code, 'INVALID_TRANSFORM');
  first.send({ type: 'PLAYER_TRANSFORM', transform: { ...spawnPoint, x: spawnPoint.x - 0.25, y: 0 } });
  assert.equal((await second.next('PLAYER_TRANSFORM')).transform.x, spawnPoint.x - 0.25);

  second.send({ type: 'CHAT_MESSAGE', channel: 'meeting:A03', text: 'Restricted' });
  assert.equal((await second.next('ERROR')).code, 'CHAT_FORBIDDEN');
  second.send({ type: 'CHAT_MESSAGE', channel: 'proximity', text: '   ' });
  assert.equal((await second.next('ERROR')).code, 'INVALID_CHAT');
  second.send({ type: 'CHAT_MESSAGE', channel: 'proximity', text: '  Xin   chào  ' });
  assert.equal((await first.next('CHAT_MESSAGE')).message.text, 'Xin chào');

  const deskId = OFFICE_MAP_DATA.desks.find((desk) => desk.zoneId === 'A02')!.id;
  const claim = await command('claim-desk', { type: 'CLAIM_DESK', payload: { deskId, playerName: 'Forged name' } });
  assert.equal(claim.status, 200, log);
  assert.equal(claim.data.result.profile.claimedDeskId, deskId);
  const deskUpdate = await second.next('DESK_LAYOUT_UPDATED');
  assert.equal(deskUpdate.layout?.ownerId, employee.data.user.id);
  assert.equal(deskUpdate.layout?.ownerName, employee.data.user.displayName);
  first.send({ type: 'TRIGGER_EMOTE', emote: 'wave' });
  assert.equal((await second.next('EMOTE')).emote, 'wave');

  const chairId = OFFICE_MAP_DATA.chairs.find((chair) => chair.zoneId === 'A01')!.id;
  first.send({ type: 'REQUEST_SIT', chairId, requestId: 'first' });
  assert.equal((await first.next('CHAIR_RESULT')).accepted, true);
  assert.equal((await second.next('CHAIR_OCCUPANCY_UPDATED')).occupiedChairs[chairId], firstJoined.playerId);
  second.send({ type: 'REQUEST_SIT', chairId, requestId: 'second' });
  assert.equal((await second.next('CHAIR_RESULT')).accepted, false);
  first.socket.close();
  assert.equal((await second.next('PLAYER_LEFT')).playerId, firstJoined.playerId);
  assert.equal((await second.next('ONLINE_COUNT')).count, 1);
  assert.deepEqual((await second.next('CHAIR_OCCUPANCY_UPDATED')).occupiedChairs, {});
  second.send({ type: 'REQUEST_SIT', chairId, requestId: 'after-cleanup' });
  assert.equal((await second.next('CHAIR_RESULT')).accepted, true);

  assert.equal((await api('/api/auth/logout', { method: 'POST', cookie: guest })).status, 200);
  assert.equal(await second.close, 4401);
  assert.deepEqual((await api('/api/auth/session', { cookie: guest })).data, { user: null });
  assert.equal((await api('/api/players/me/profile', { cookie: guest })).status, 401);
  assert.doesNotMatch(log, /Unhandled API error|\[wrangler:error\]/);
});
