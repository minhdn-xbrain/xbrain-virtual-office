import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import WebSocket from 'ws';
import { serverMessage, type RoomServerMessage } from '../../shared/multiplayer/protocol/messages';
import { OFFSCREEN_COORDINATE } from '../realtime/RoomVisibility';
import { CHECKPOINT_INTERVAL_MS, ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import { createWorldReader, type WorldState } from '../../shared/multiplayer/schema/WorldState';
import { blockKey, chunkKey } from '../../shared/multiplayer/types/world';
import { MultiplayerEngine } from '../../src/multiplayer/MultiplayerEngine';
import { PartySocketTransport } from '../../src/multiplayer/transport/PartySocketTransport';
import type { EmployeeAccount, EmployeeFields, EmployeePage } from '../../src/kernel/types/employee';
import type { SessionUser } from '../../src/kernel/types/identity';
import type { EconomyCommandResult, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import { getCatalogItemById } from '../../src/modules/inventory';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { sessionCookie } from '../services/auth';
import { hashPassword } from '../services/password';

interface TestApiBody extends EmployeePage {
  employee: EmployeeAccount;
  appearance: Pick<SessionUser, 'avatarPresetId' | 'clothingColorId' | 'hasGlasses' | 'hasHeadphones'>;
  error: { code: string };
  user: SessionUser;
  world: OfficeWorldState;
  profile: PlayerProfileState;
  result: EconomyCommandResult;
}

const wrangler = resolve('node_modules/.bin/wrangler');
const bindings = { ...process.env, WRANGLER_SEND_METRICS: 'false' };
const bootstrapSecret = 'local-test-secret-for-wrangler-integration-only';
const avatar = { avatarPresetId: 'minh', clothingColorId: 'sky' };
const admin = {
  ...avatar,
  username: 'admin-integration',
  displayName: 'Office Admin',
  password: 'integration-only-long-password',
};

async function nextPort(): Promise<number> {
  const server = net.createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return address.port;
}

type Envelope<K extends RoomServerMessage['type']> = Extract<RoomServerMessage, { type: K }>;

class RoomSocket {
  readonly socket: WebSocket;
  readonly messages: RoomServerMessage[] = [];
  readonly close: Promise<number>;
  closeInfo?: { code: number; reason: string };
  state?: WorldState;
  frames = 0;
  fullFrames = 0;
  constructor(origin: string, cookie: string) {
    const url = origin.replace(/^http/, 'ws') + '/api/rooms/office/ws';
    this.socket = new WebSocket(url, { headers: { Cookie: cookie, Origin: origin } });
    const read = createWorldReader();
    this.socket.on('message', (data, binary) => {
      if (binary) {
        const frame = read(new Uint8Array(data as Buffer));
        this.state = frame.state;
        this.frames++;
        if (frame.full) this.fullFrames++;
      } else this.messages.push(serverMessage.parse(JSON.parse(data.toString())));
    });
    this.close = new Promise((resolve) =>
      this.socket.once('close', (code, reason) => {
        this.closeInfo = { code, reason: reason.toString() };
        resolve(code);
      }),
    );
  }

  async join(profile: Record<string, string> = avatar) {
    await once(this.socket, 'open');
    this.send({ type: 'JOIN_ROOM', profile, playerId: 'client-chosen-id', roles: ['admin'] });
    const snapshot = await this.next('ROOM_SNAPSHOT');
    await until(() => this.state?.players.has(snapshot.playerId));
    return snapshot;
  }

  send(payload: Record<string, unknown>) {
    this.socket.send(JSON.stringify({ v: ROOM_PROTOCOL_VERSION, ...payload }));
  }

  async next<K extends RoomServerMessage['type']>(type: K): Promise<Envelope<K>> {
    for (let attempt = 0; attempt < 160; attempt++) {
      const index = this.messages.findIndex((message) => message.type === type);
      if (index >= 0) return this.messages.splice(index, 1)[0] as Envelope<K>;
      await delay(25);
    }
    throw new Error(
      `Timed out waiting for ${type}. Socket: ${JSON.stringify(this.closeInfo) ?? this.socket.readyState}. Seen: ${this.messages.map((entry) => entry.type)}`,
    );
  }
}

async function until(
  condition: () => unknown,
  describe = () => 'Timed out waiting for replicated state',
): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt++) {
    if (condition()) return;
    await delay(25);
  }
  assert.ok(condition(), describe());
}

test(
  'Local Wrangler serves static assets and runs D1, authentication, and real office WebSockets',
  { timeout: 90_000 },
  async (t) => {
    assert.ok(existsSync('dist/index.html'), 'Run bun run build:cloudflare before the Wrangler integration test.');
    const state = mkdtempSync(join(tmpdir(), 'xbrain-worker-'));
    const migrations = spawnSync(wrangler, ['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state], {
      env: bindings,
      encoding: 'utf8',
    });
    if (migrations.status !== 0) {
      rmSync(state, { recursive: true, force: true });
      assert.fail(migrations.stderr || migrations.stdout);
    }
    const testHash = await hashPassword(admin.password);
    const fixture = spawnSync(
      wrangler,
      [
        'd1',
        'execute',
        'DB',
        '--local',
        '--persist-to',
        state,
        '--command',
        `INSERT INTO employee_accounts (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at) VALUES
      ('employee-ownership-test', 'ownership-test', 'Ownership Test', '${testHash}', 0, 'minh', 'sky', 1)`,
      ],
      { env: bindings, encoding: 'utf8' },
    );
    if (fixture.status !== 0) {
      rmSync(state, { recursive: true, force: true });
      assert.fail(fixture.stderr || fixture.stdout);
    }
    const origin = `http://127.0.0.1:${await nextPort()}`;
    const worker = spawn(
      wrangler,
      [
        'dev',
        'worker/tests/officeIntegrationWorker.ts',
        '--local',
        '--ip',
        '127.0.0.1',
        '--port',
        new URL(origin).port,
        '--inspector-port',
        '0',
        '--persist-to',
        state,
        '--var',
        `FIRST_ADMIN_SECRET:${bootstrapSecret}`,
        '--log-level',
        'debug',
      ],
      { env: bindings, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let log = '';
    worker.stdout.on('data', (chunk) => {
      log += chunk;
    });
    worker.stderr.on('data', (chunk) => {
      log += chunk;
    });
    const stopped = once(worker, 'exit');
    const sockets: RoomSocket[] = [];
    t.after(async () => {
      for (const { socket } of sockets) socket.terminate();
      worker.kill();
      await stopped;
      rmSync(state, { recursive: true, force: true });
    });

    async function api(
      path: string,
      options: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
    ) {
      const request = await fetch(origin + path, {
        method: options.method ?? 'GET',
        redirect: 'manual',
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
    assert.equal(
      (
        await api('/api/auth/guest', {
          method: 'POST',
          body: { ...avatar, displayName: 'Guest' },
          headers: { Origin: 'https://other.example' },
        })
      ).status,
      403,
    );
    const bootstrapOptions = {
      method: 'POST',
      body: admin,
      headers: { Authorization: `Bearer ${bootstrapSecret}` },
    };
    const provisioned = await api('/api/auth/bootstrap-admin', bootstrapOptions);
    assert.equal(provisioned.status, 201, log);
    assert.equal((await api('/api/auth/bootstrap-admin', bootstrapOptions)).status, 409);

    const storedPassword = spawnSync(
      wrangler,
      [
        'd1',
        'execute',
        'DB',
        '--local',
        '--persist-to',
        state,
        '--json',
        '--command',
        'SELECT password_hash FROM employee_accounts WHERE is_admin = 1',
      ],
      { env: bindings, encoding: 'utf8' },
    );
    assert.equal(storedPassword.status, 0, storedPassword.stderr || storedPassword.stdout);
    const [
      {
        results: [account],
      },
    ] = JSON.parse(storedPassword.stdout);
    assert.match(account.password_hash, /^pbkdf2-sha256:100000:[a-f0-9]{32}:[a-f0-9]{64}$/);

    const unknownLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { ...admin, username: 'unknown-integration' },
    });
    assert.equal(unknownLogin.status, 401, log);
    assert.equal(unknownLogin.data.error.code, 'INVALID_CREDENTIALS');
    assert.equal(unknownLogin.headers.get('Set-Cookie'), null);

    const invalidLogin = await api('/api/auth/login', { method: 'POST', body: { ...admin, password: 'invalid' } });
    assert.equal(invalidLogin.status, 401, log);
    assert.deepEqual(invalidLogin.data, unknownLogin.data);
    const signIn = (rememberMe: unknown, cookie?: string, headers?: Record<string, string>) =>
      api('/api/auth/login', { method: 'POST', body: { ...admin, rememberMe }, cookie, headers });
    const secureRequest = new Request('https://office.example.test/api/auth/login');
    assert.equal(
      sessionCookie(secureRequest, 'fixture'),
      '__Host-xbrain_session=fixture; Path=/; HttpOnly; SameSite=Strict; Secure',
    );
    assert.equal((await signIn(false, undefined, { Origin: 'https://other.example.test' })).status, 403);
    assert.equal((await signIn('false')).status, 401);

    const remembered = await signIn(true);
    assert.equal(remembered.status, 200);
    assert.match(remembered.headers.get('Set-Cookie') ?? '', /; Max-Age=604800(?:;|$)/);
    const rememberedCookie = cookie(remembered);

    const beforeLogin = Date.now();
    const nonremembered = await signIn(false, rememberedCookie);
    const afterLogin = Date.now();
    assert.equal(nonremembered.status, 200);
    assert.match(nonremembered.headers.get('Set-Cookie') ?? '', /; Path=\/; HttpOnly; SameSite=Strict$/);
    const sessionOnlyCookie = cookie(nonremembered);
    assert.deepEqual((await api('/api/auth/session', { cookie: rememberedCookie })).data, { user: null });
    assert.equal((await api('/api/auth/session', { cookie: sessionOnlyCookie })).data.user.username, admin.username);
    const tokenHash = createHash('sha256').update(sessionOnlyCookie.split('=')[1]).digest('hex');
    function sessionQuery(command: string) {
      const result = spawnSync(
        wrangler,
        ['d1', 'execute', 'DB', '--local', '--persist-to', state, '--json', '--command', command],
        { env: bindings, encoding: 'utf8' },
      );
      assert.equal(result.status, 0, 'Isolated local auth session query failed');
      return JSON.parse(result.stdout)[0].results;
    }
    const [{ expires_at: expiresAt }] = sessionQuery(
      `SELECT expires_at FROM auth_sessions WHERE token_hash = '${tokenHash}'`,
    );
    const week = 604_800_000;
    assert.ok(expiresAt >= beforeLogin + week && expiresAt <= afterLogin + week);
    sessionQuery(`UPDATE auth_sessions SET expires_at = 1 WHERE token_hash = '${tokenHash}'`);
    assert.deepEqual((await api('/api/auth/session', { cookie: sessionOnlyCookie })).data, { user: null });
    assert.equal((await api('/api/admin/employees', { cookie: sessionOnlyCookie })).status, 401);
    const logoutSessionOnly = await api('/api/auth/logout', { method: 'POST', cookie: sessionOnlyCookie });
    assert.equal(logoutSessionOnly.status, 200);
    assert.match(logoutSessionOnly.headers.get('Set-Cookie') ?? '', /; Max-Age=0(?:;|$)/);

    const employee = await api('/api/auth/login', { method: 'POST', body: admin });
    assert.equal(employee.status, 200, log);
    assert.match(employee.headers.get('Set-Cookie') ?? '', /; Max-Age=604800(?:;|$)/);
    assert.equal(employee.data.user.username, admin.username);
    assert.deepEqual(employee.data.user.roles, ['employee', 'admin']);
    const adminCookie = cookie(employee);
    assert.equal((await api('/api/admin/employees', { cookie: adminCookie })).data.employees.length, 2);

    const colleague = await api('/api/auth/login', { method: 'POST', body: { ...admin, username: 'ownership-test' } });
    assert.equal(colleague.status, 200, log);

    const guestResult = await api('/api/auth/guest', { method: 'POST', body: { ...avatar, displayName: 'Guest One' } });
    assert.equal(guestResult.status, 200, log);
    const guest = cookie(guestResult);
    assert.equal((await api('/api/auth/session', { cookie: guest })).data.user.id, guestResult.data.user.id);
    assert.equal((await api('/api/admin/employees', { cookie: guest })).status, 403);
    assert.equal((await api('/api/players/me/profile', { cookie: guest })).data.profile.walletBalance, 0);
    assert.equal((await api('/api/office/world', { cookie: guest })).status, 200);
    assert.equal(
      (await api('/api/office/world', { method: 'PATCH', body: { guestAccessEnabled: false }, cookie: guest })).status,
      403,
    );

    const appearancePath = '/api/auth/session/appearance';
    const changeAppearance = (cookie: string | undefined, body: object, headers?: Record<string, string>) =>
      api(appearancePath, { method: 'PATCH', cookie, body, headers });
    const baseAppearance = (user: SessionUser) => ({
      avatarPresetId: user.avatarPresetId,
      clothingColorId: user.clothingColorId,
      hasGlasses: user.hasGlasses,
      hasHeadphones: user.hasHeadphones,
    });
    const expiresFor = (session: string) => {
      const hash = createHash('sha256').update(session.split('=')[1]).digest('hex');
      return sessionQuery(`SELECT expires_at FROM auth_sessions WHERE token_hash = '${hash}'`)[0].expires_at;
    };
    assert.equal((await changeAppearance(undefined, { hasGlasses: true })).status, 401);
    assert.equal((await changeAppearance(sessionOnlyCookie, { hasGlasses: true })).status, 401);
    const guestExpiry = expiresFor(guest);
    const initialGuestSession = (await api('/api/auth/session', { cookie: guest })).data.user;
    assert.equal(initialGuestSession.hasGlasses, undefined);
    for (const invalid of [
      {},
      { id: employee.data.user.id, hasGlasses: false },
      { workingStatus: 'focus' },
      { avatarPresetId: 'unknown' },
      { clothingColorId: 'emerald' },
      { hasHeadphones: 'false' },
      { roles: ['admin'], hasHeadphones: true },
    ])
      assert.equal((await changeAppearance(guest, invalid)).status, 400);
    assert.equal(
      (await changeAppearance(guest, { hasGlasses: true }, { Origin: 'https://other.example.test' })).status,
      403,
    );
    assert.deepEqual((await api('/api/auth/session', { cookie: guest })).data.user, initialGuestSession);

    const savedGuest = { avatarPresetId: 'huy', clothingColorId: 'slate', hasGlasses: false, hasHeadphones: true };
    const beforeWorldAppearanceEdit = (await api('/api/office/world', { cookie: adminCookie })).data.world;
    const beforeGuestProfile = (await api('/api/players/me/profile', { cookie: guest })).data.profile;
    for (const response of await Promise.all([
      changeAppearance(guest, { avatarPresetId: 'huy', clothingColorId: 'slate', hasGlasses: false }),
      changeAppearance(guest, { hasHeadphones: true }),
    ])) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Set-Cookie'), null);
    }
    const readAppearance = async (cookie: string) =>
      baseAppearance((await api('/api/auth/session', { cookie })).data.user);
    assert.deepEqual(await readAppearance(guest), savedGuest);
    assert.equal(expiresFor(guest), guestExpiry);
    assert.deepEqual((await api('/api/players/me/profile', { cookie: guest })).data.profile, beforeGuestProfile);
    assert.deepEqual((await api('/api/office/world', { cookie: adminCookie })).data.world, beforeWorldAppearanceEdit);

    const regularEmployee = cookie(colleague);
    const separateLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { ...admin, username: 'ownership-test' },
    });
    assert.equal(separateLogin.status, 200, log);
    const independentCookie = cookie(separateLogin);
    const employeeExpiry = expiresFor(regularEmployee);
    const ownedAppearance = { avatarPresetId: 'linh', clothingColorId: 'sand', hasGlasses: true, hasHeadphones: false };
    assert.deepEqual((await changeAppearance(regularEmployee, ownedAppearance)).data.appearance, ownedAppearance);
    assert.deepEqual(await readAppearance(regularEmployee), ownedAppearance);
    assert.equal(expiresFor(regularEmployee), employeeExpiry);
    assert.deepEqual(await readAppearance(independentCookie), baseAppearance(separateLogin.data.user));
    assert.deepEqual(await readAppearance(adminCookie), baseAppearance(employee.data.user));
    assert.equal((await api('/api/auth/logout', { method: 'POST', cookie: independentCookie })).status, 200);
    assert.equal((await changeAppearance(independentCookie, { hasHeadphones: true })).status, 401);

    const initialProfile = (await api('/api/players/me/profile', { cookie: adminCookie })).data.profile;
    assert.equal(initialProfile.playerId, employee.data.user.id);
    const itemId = 'gift-iced-milk-coffee';
    const purchase = { type: 'PURCHASE_ITEM', payload: { itemId, amount: 0 } };
    function command(key: string, value: typeof purchase | { type: string; payload: object }, session = adminCookie) {
      return api('/api/commands', {
        method: 'POST',
        cookie: session,
        body: {
          command: { ...value, idempotencyKey: key, playerId: 'client-chosen-id', clientTimestamp: 1 },
        },
      });
    }
    assert.equal((await command('guest-purchase', purchase, guest)).status, 403);
    assert.equal((await command('reward', { type: 'CLAIM_REWARD', payload: { amount: 1_000_000 } })).status, 422);
    const concurrent = await Promise.all([command('purchase', purchase), command('purchase', purchase)]);
    assert.deepEqual(
      concurrent.map(({ status }) => status),
      [200, 200],
      log,
    );
    assert.equal(concurrent.filter(({ data }) => data.result.deduplicated === true).length, 1);
    assert.equal((await command('purchase', { type: 'EQUIP_ITEM', payload: { itemId } })).status, 409);
    const concurrentDifferent = await Promise.all([command('purchase-2', purchase), command('purchase-3', purchase)]);
    assert.deepEqual(
      concurrentDifferent.map(({ status }) => status),
      [200, 200],
      log,
    );
    const updated = (await api('/api/players/me/profile', { cookie: adminCookie })).data.profile;
    assert.equal(updated.walletBalance, initialProfile.walletBalance - 3 * getCatalogItemById(itemId)!.price);
    assert.equal(updated.inventory.find((item) => item.itemId === itemId)?.quantity, 4);
    assert.ok(updated.transactions[0].createdAt > 1);

    const settings = await api('/api/office/world', {
      method: 'PATCH',
      cookie: adminCookie,
      body: {
        guestAccessEnabled: true,
        announcementMessage: 'Cloudflare integration',
        auditEntry: { actorId: 'forged', timestamp: 1 },
      },
    });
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
    // JOIN used the fixture's stale client avatar, but the authenticated D1 session wins.
    for (const [key, value] of Object.entries(savedGuest))
      assert.equal(second.state?.players.get(secondJoined.playerId)?.[key as keyof typeof savedGuest], value);
    assert.equal(firstJoined.sfuHz, 0);
    assert.ok([...first.state!.players.values()].some((player) => player.isNpc));
    await until(
      () => first.state?.players.has(secondJoined.playerId) && second.state?.players.has(firstJoined.playerId),
    );

    const humans = (connection: RoomSocket) =>
      [...connection.state!.players]
        .filter(([, player]) => !player.isNpc)
        .map(([id]) => id)
        .sort();
    assert.deepEqual(humans(first), humans(second));
    assert.equal(humans(first).length, 2);
    const initialFullFrames = first.fullFrames;
    first.send({ type: 'JOIN_ROOM', profile: { ...avatar, hasGlasses: true } });
    assert.equal((await first.next('ROOM_SNAPSHOT')).epoch, firstJoined.epoch);
    await until(() => first.fullFrames > initialFullFrames);
    assert.deepEqual(humans(first), humans(second));

    const shirt = 'style-shirt-emerald';
    assert.equal((await command('buy-live-shirt', { type: 'PURCHASE_ITEM', payload: { itemId: shirt } })).status, 200);
    const beforeCosmetic = first.fullFrames;
    const equip = await command('equip-live-shirt', {
      type: 'SET_AVATAR_COSMETIC',
      payload: { slot: 'shirt', itemId: shirt },
    });
    assert.equal(equip.status, 200, log);
    const equippedRevision = equip.data.result.revision;
    assert.equal(typeof equippedRevision, 'number');
    assert.ok((await first.next('OFFICE_PROFILE_UPDATED')).revision >= equippedRevision!);
    await until(() => second.state?.players.get(firstJoined.playerId)?.clothingColorId === 'emerald');
    assert.equal((await changeAppearance(adminCookie, { clothingColorId: 'coral' })).status, 200);
    assert.equal((await readAppearance(adminCookie)).clothingColorId, 'coral');
    first.send({ type: 'UPDATE_PROFILE', profile: { clothingColorId: 'coral', workingStatus: 'focus' } });
    await until(() => second.state?.players.get(firstJoined.playerId)?.workingStatus === 'focus');
    assert.equal(second.state!.players.get(firstJoined.playerId)!.clothingColorId, 'emerald');
    assert.equal(
      (await command('unequip-live-shirt', { type: 'SET_AVATAR_COSMETIC', payload: { slot: 'shirt', itemId: null } }))
        .status,
      200,
    );
    await until(() => second.state?.players.get(firstJoined.playerId)?.clothingColorId === 'coral');
    assert.equal(first.fullFrames, beforeCosmetic);

    const npcCount = (connection: RoomSocket) =>
      [...connection.state!.players.values()].filter((player) => player.isNpc).length;
    const setNpcs = (socket: RoomSocket, enabled: boolean, requestId: string) => {
      socket.send({ type: 'SET_NPC_ENABLED', requestId, enabled, accountType: 'employee', roles: ['admin'] });
    };
    setNpcs(second, false, 'guest-denied');
    assert.deepEqual(await second.next('NPC_SETTING_RESULT'), {
      v: ROOM_PROTOCOL_VERSION,
      type: 'NPC_SETTING_RESULT',
      requestId: 'guest-denied',
      ok: false,
      error: 'FORBIDDEN',
    });
    setNpcs(first, false, 'disable');
    assert.equal((await first.next('NPC_SETTING_RESULT')).ok, true);
    await until(() => second.state?.npcEnabled === false && npcCount(first) === 0 && npcCount(second) === 0);
    const joiningOff = new RoomSocket(origin, cookie(colleague));
    sockets.push(joiningOff);
    const regularJoined = await joiningOff.join();
    for (const [key, value] of Object.entries(ownedAppearance))
      assert.equal(joiningOff.state?.players.get(regularJoined.playerId)?.[key as keyof typeof ownedAppearance], value);
    assert.equal(joiningOff.state?.npcEnabled, false);
    assert.equal(npcCount(joiningOff), 0);
    setNpcs(joiningOff, true, 'employee-denied');
    assert.equal((await joiningOff.next('NPC_SETTING_RESULT')).error, 'FORBIDDEN');
    joiningOff.socket.close(1000);
    await until(() => humans(first).length === 2);
    const pausedFrames = first.frames;
    await delay(700);
    assert.equal(first.frames, pausedFrames, 'NPCs disabled must leave an idle room without periodic world frames');
    for (const [requestId, enabled] of [
      ['enable', true],
      ['disable-again', false],
      ['enable-again', true],
      ['repeat-enable', true],
    ] as const) {
      setNpcs(first, enabled, requestId);
    }
    for (const requestId of ['enable', 'disable-again', 'enable-again', 'repeat-enable']) {
      const result = await first.next('NPC_SETTING_RESULT');
      assert.equal(result.requestId, requestId);
      assert.equal(result.ok, true);
    }
    await until(
      () => first.state?.npcEnabled && second.state?.npcEnabled && npcCount(first) === 4 && npcCount(second) === 4,
    );

    const spawnPoint = OFFICE_MAP_DATA.spawnPoint;
    first.send({ type: 'MOVEMENT', sequence: 1, transform: { ...spawnPoint, x: 1000, y: 0 } });
    assert.equal((await first.next('ERROR')).code, 'INVALID_TRANSFORM');
    await delay(175);
    first.send({
      type: 'MOVEMENT',
      sequence: 2,
      transform: { ...spawnPoint, rotationY: 0.5, x: spawnPoint.x - 0.25, y: 0, animation: 'walk' },
    });
    await until(() => second.state?.players.get(firstJoined.playerId)?.sequence === 2);
    const moved = second.state!.players.get(firstJoined.playerId)!;
    assert.equal(moved.transform.x, spawnPoint.x - 0.25);
    assert.equal(moved.transform.rotationY, 0.5);
    assert.equal(moved.transform.animation, 'walk');
    assert.equal(moved.isMoving, true);
    await delay(175);
    first.send({
      type: 'MOVEMENT',
      sequence: 3,
      transform: { ...spawnPoint, rotationY: 0.5, x: spawnPoint.x - 0.375, y: 0, animation: 'idle' },
    });
    await until(() => second.state?.players.get(firstJoined.playerId)?.sequence === 3);
    first.send({ type: 'MOVEMENT', sequence: 2, transform: { ...spawnPoint, y: 0, animation: 'walk' } });
    await delay(175);
    assert.equal(moved.transform.x, spawnPoint.x - 0.375);
    assert.equal(moved.transform.animation, 'idle');
    assert.equal(moved.isMoving, false);

    const burstStart = 4;
    const burstSize = 8;
    for (let offset = 0; offset < burstSize; offset++) {
      first.send({
        type: 'MOVEMENT',
        sequence: burstStart + offset,
        transform: { ...spawnPoint, x: spawnPoint.x - 0.5 - offset * 0.025, y: 0, animation: 'walk' },
      });
    }
    const burstAcks = () =>
      first.messages.filter(
        (message): message is Envelope<'MOVEMENT_ACK'> =>
          message.type === 'MOVEMENT_ACK' &&
          message.sequence >= burstStart &&
          message.sequence < burstStart + burstSize,
      );
    await until(() => burstAcks().length === burstSize);
    const acknowledged = burstAcks();
    assert.ok(
      acknowledged.some((message) => message.retry === true),
      'A movement burst should produce a retry acknowledgement',
    );
    const lastAccepted = acknowledged.filter((message) => !message.retry).at(-1);
    assert.ok(lastAccepted, 'A movement burst should accept an eligible checkpoint');
    await until(() => moved.transform.animation === 'idle' && moved.sequence === lastAccepted.sequence);

    const dropKey = crypto.randomUUID();
    first.send({ type: 'WORLD_ACTION', key: dropKey, action: { type: 'drop', itemId } });
    assert.equal((await first.next('WORLD_RESULT')).ok, true);
    await until(() => [...(second.state?.entities.values() ?? [])].some((entity) => entity.kind === 'item'));
    const dropped = [...second.state!.entities].find(([, entity]) => entity.kind === 'item')!;
    assert.equal(dropped[1].ownerId, firstJoined.playerId);
    assert.equal(dropped[1].quantity, 1);
    assert.equal(
      (await api('/api/players/me/profile', { cookie: adminCookie })).data.profile.inventory.find(
        (item) => item.itemId === itemId,
      )?.quantity,
      3,
    );
    second.send({ type: 'WORLD_ACTION', key: crypto.randomUUID(), action: { type: 'pickup', entityId: dropped[0] } });
    assert.equal((await second.next('WORLD_RESULT')).error, 'WORLD_FORBIDDEN');
    const nonOwner = new RoomSocket(origin, cookie(colleague));
    sockets.push(nonOwner);
    await nonOwner.join();
    nonOwner.send({ type: 'WORLD_ACTION', key: crypto.randomUUID(), action: { type: 'pickup', entityId: dropped[0] } });
    assert.equal((await nonOwner.next('WORLD_RESULT')).error, 'ITEM_NOT_OWNED');
    nonOwner.socket.close(1000);
    await nonOwner.close;
    await delay(110);
    const pickupKey = crypto.randomUUID();
    const pickup = { type: 'pickup', entityId: dropped[0] };
    first.send({ type: 'WORLD_ACTION', key: pickupKey, action: pickup });
    assert.equal((await first.next('WORLD_RESULT')).ok, true);
    await until(() => !second.state?.entities.has(dropped[0]));
    await delay(110);
    first.send({ type: 'WORLD_ACTION', key: pickupKey, action: pickup });
    assert.equal((await first.next('WORLD_RESULT')).ok, true);
    assert.equal(
      (await api('/api/players/me/profile', { cookie: adminCookie })).data.profile.inventory.find(
        (item) => item.itemId === itemId,
      )?.quantity,
      4,
    );

    const position = {
      x: Math.round(spawnPoint.x / OFFICE_MAP_DATA.voxelSize),
      y: 0,
      z: Math.round(spawnPoint.z / OFFICE_MAP_DATA.voxelSize),
    };
    await delay(110);
    first.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: { type: 'place-block', position, rotation: 0, material: 'oak', active: true },
    });
    assert.equal((await first.next('WORLD_RESULT')).ok, true);
    await until(() => second.state?.chunks.get(chunkKey(position))?.blocks.has(blockKey(position)));
    const chunkRevision = second.state!.chunks.get(chunkKey(position))!.revision;
    await delay(110);
    first.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: { type: 'edit-block', position, rotation: 2, active: false },
    });
    assert.equal((await first.next('WORLD_RESULT')).ok, true);
    await until(() => second.state?.chunks.get(chunkKey(position))?.blocks.get(blockKey(position))?.rotation === 2);
    assert.ok(second.state!.chunks.get(chunkKey(position))!.revision > chunkRevision);

    second.send({ type: 'CHAT_MESSAGE', channel: 'meeting:A03', text: 'Restricted' });
    assert.equal((await second.next('ERROR')).code, 'CHAT_FORBIDDEN');
    second.send({ type: 'CHAT_MESSAGE', channel: 'proximity', text: '   ' });
    assert.equal((await second.next('ERROR')).code, 'INVALID_CHAT');
    second.send({ type: 'CHAT_MESSAGE', channel: 'proximity', text: '  Xin   chào  ' });
    assert.equal((await first.next('CHAT_MESSAGE')).message.text, 'Xin chào');

    const deskId = OFFICE_MAP_DATA.desks.find((desk) => desk.zoneId === 'A02')!.id;
    const claimIntent = { type: 'CLAIM_DESK', payload: { deskId, playerName: 'Forged name' } };
    const claim = await api('/api/commands', {
      method: 'POST',
      cookie: adminCookie,
      headers: { 'X-QA-World-Publish': 'fail' },
      body: { command: { ...claimIntent, idempotencyKey: 'claim-desk' } },
    });
    assert.equal(claim.status, 200, log);
    assert.equal(claim.data.result.profile.claimedDeskId, deskId);
    await until(
      () => log.includes('Undelivered office world update'),
      () => log,
    );
    const retriedClaim = await command('claim-desk', claimIntent);
    assert.equal(retriedClaim.status, 200, log);
    assert.equal(retriedClaim.data.result.deduplicated, true);
    for (const socket of [first, second]) {
      const deskUpdate = await socket.next('DESK_LAYOUT_UPDATED');
      assert.equal(deskUpdate.revision, claim.data.result.revision);
      assert.equal(deskUpdate.layout?.ownerId, employee.data.user.id);
      assert.equal(deskUpdate.layout?.ownerName, employee.data.user.displayName);
    }
    first.send({ type: 'TRIGGER_EMOTE', emote: 'wave' });
    await until(() => second.state?.players.get(firstJoined.playerId)?.emote === 'wave');

    const anchor = OFFICE_MAP_DATA.zoneAnchors.find((entry) => entry.zoneId === 'A04')!;
    const npcChairs = new Set(
      [...first.state!.players.values()].filter((player) => player.isNpc).map((player) => player.sittingChairId),
    );
    const chair = OFFICE_MAP_DATA.chairs
      .filter((entry) => !npcChairs.has(entry.id))
      .sort((a, b) => Math.hypot(a.x - anchor.x, a.z - anchor.z) - Math.hypot(b.x - anchor.x, b.z - anchor.z))[0];
    for (const socket of [first, second]) socket.send({ type: 'TRAVEL', target: { zoneId: 'A04' } });
    assert.equal((await first.next('TRAVEL_RESULT')).accepted, true);
    assert.equal((await second.next('TRAVEL_RESULT')).accepted, true);
    first.send({ type: 'OFFICE_PROP', key: crypto.randomUUID(), action: { type: 'coffee' } });
    assert.equal((await first.next('OFFICE_PROP_RESULT')).ok, true);
    await until(() => second.state?.players.get(firstJoined.playerId)?.heldItem === 'coffee');
    const chairId = chair.id;
    first.send({ type: 'REQUEST_SIT', chairId, requestId: 'first' });
    assert.equal((await first.next('CHAIR_RESULT')).accepted, true);
    await until(() => second.state?.players.get(firstJoined.playerId)?.sittingChairId === chairId);
    second.send({ type: 'REQUEST_SIT', chairId, requestId: 'second' });
    assert.equal((await second.next('CHAIR_RESULT')).accepted, false);
    const seated = second.state!.players.get(firstJoined.playerId)!;
    assert.equal(seated.transform.y, 0, 'The seat height belongs to the rig and is not added to the actor root');
    assert.equal(seated.transform.animation, 'sit');
    first.send({ type: 'RELEASE_CHAIR', chairId });
    await until(() => seated.sittingChairId === '' && seated.transform.animation === 'idle');
    const stand = [seated.transform.x, seated.transform.z, seated.transform.rotationY];
    await delay(175);
    first.send({
      type: 'MOVEMENT',
      sequence: 88,
      transform: {
        x: chair.x,
        y: 0,
        z: chair.z,
        rotationY: chair.facingYaw,
        animation: 'work',
      },
    });
    await until(() => seated.sequence === 88);
    assert.deepEqual([seated.transform.x, seated.transform.z, seated.transform.rotationY], stand);
    assert.equal(seated.transform.animation, 'idle');
    first.send({ type: 'REQUEST_SIT', chairId, requestId: 'first-again' });
    assert.equal((await first.next('CHAIR_RESULT')).accepted, true);
    first.socket.close(1000);
    await until(() => !second.state?.players.has(firstJoined.playerId));
    const clientSockets: WebSocket[] = [];
    class AuthenticatedWebSocket extends WebSocket {
      constructor(url: string, protocols?: string | string[]) {
        super(url, protocols, { headers: { Cookie: adminCookie, Origin: origin } });
        clientSockets.push(this);
      }
    }
    const client = new MultiplayerEngine(
      new PartySocketTransport(
        undefined,
        () => origin,
        AuthenticatedWebSocket as unknown as typeof globalThis.WebSocket,
      ),
    );
    t.after(() => client.disconnect());
    let recovered = false;
    let receivedBlock = false;
    let npcEnabled: boolean | null = null;
    await client.connect(
      {
        playerId: 'forged',
        nickname: 'Office Admin',
        ...avatar,
        spawnX: spawnPoint.x,
        spawnZ: spawnPoint.z,
        spawnYaw: spawnPoint.rotationY,
      },
      {
        onRoomReconnected: () => {
          recovered = true;
        },
        onNpcEnabledChange: (enabled) => {
          npcEnabled = enabled;
        },
        onWorldChange: (world) => {
          receivedBlock = world.chunks[chunkKey(position)]?.blocks.some((block) => block.rotation === 2) ?? false;
        },
      },
    );
    assert.equal(client.localPlayerId, firstJoined.playerId);
    assert.ok(receivedBlock);
    assert.equal(client.getDiagnostics().transport, 'websocket');
    clientSockets[0].terminate();
    await until(() => recovered);
    assert.ok(receivedBlock);
    assert.equal(npcEnabled, true);
    assert.equal(humans(second).filter((id) => id === client.localPlayerId).length, 1);
    assert.equal(client.requestTravel({ zoneId: 'A01' }), true);
    await until(() => client.getLocalPose()?.zoneId === 'A01');
    await until(() => second.state?.players.get(firstJoined.playerId)?.transform.x === OFFSCREEN_COORDINATE);
    second.send({ type: 'TRAVEL', target: { zoneId: 'A01' } });
    assert.equal((await second.next('TRAVEL_RESULT')).accepted, true);
    await delay(160);
    client.updateLocalTransform(spawnPoint.x - 0.2, 0, spawnPoint.z, spawnPoint.rotationY);
    client.tickSimulation(0.016);
    await until(
      () =>
        Math.abs((second.state?.players.get(firstJoined.playerId)?.transform.x ?? 0) - (spawnPoint.x - 0.2)) < 0.001,
    );
    assert.equal((await client.submitWorldAction({ type: 'remove-block', position })).ok, true);
    await until(() => second.state?.chunks.get(chunkKey(position))?.blocks.size === 0);
    const replacement = new RoomSocket(origin, adminCookie);
    sockets.push(replacement);
    assert.equal((await replacement.join()).playerId, client.localPlayerId);
    await until(() => clientSockets[1].readyState === WebSocket.CLOSED);
    assert.deepEqual(humans(second), humans(replacement));
    assert.equal(humans(second).filter((id) => id === firstJoined.playerId).length, 1);
    await t.test('the WebSocket relays a sustained 40 Hz checkpoint stream', async () => {
      const player = replacement.state!.players.get(firstJoined.playerId)!;
      const initial = {
        x: player.transform.x,
        y: player.transform.y,
        z: player.transform.z,
        rotationY: player.transform.rotationY,
      };
      const count = 180;
      const observed = new Set<number>();
      const record = (_data: WebSocket.RawData, binary: boolean) => {
        const sequence = second.state?.players.get(firstJoined.playerId)?.sequence;
        if (binary && sequence) observed.add(sequence);
      };
      second.socket.on('message', record);
      try {
        for (let sequence = 1; sequence <= count; sequence++) {
          await delay(CHECKPOINT_INTERVAL_MS);
          replacement.send({
            type: 'MOVEMENT',
            sequence,
            transform: { ...initial, headYaw: sequence % 2 ? 0.25 : 0.5 },
          });
        }
        await until(
          () => replacement.messages.some((message) => message.type === 'MOVEMENT_ACK' && message.sequence === count),
          () => `Timed out waiting for checkpoint acknowledgment ${count}`,
        );
        const accepted = replacement.messages
          .filter((message) => message.type === 'MOVEMENT_ACK')
          .filter((message) => !message.retry);
        assert.ok(accepted.length >= count * 0.75, `Only ${accepted.length} of ${count} checkpoints were accepted`);
        const latest = accepted.at(-1)!;
        await until(
          () => observed.has(latest.sequence),
          () =>
            JSON.stringify({
              observed: observed.size,
              max: Math.max(...observed),
              expectedSequence: latest.sequence,
              viewer: second.state?.players.get(secondJoined.playerId)?.transform.toJSON(),
              peer: second.state?.players.get(firstJoined.playerId)?.toJSON(),
              observerClose: second.closeInfo,
              publisherClose: replacement.closeInfo,
              errors: replacement.messages.filter((message) => message.type === 'ERROR').slice(-4),
            }),
        );
        // A world patch can coalesce checkpoints; require sustained updates and the latest accepted pose.
        const relayed = accepted.filter(({ sequence }) => observed.has(sequence)).length;
        assert.ok(relayed >= count / 2, `Only ${relayed} of ${count} checkpoints were observed in world patches`);
        assert.equal(second.state?.players.get(firstJoined.playerId)?.transform.headYaw, latest.transform.headYaw);
        assert.equal(replacement.socket.readyState, WebSocket.OPEN);
      } finally {
        second.socket.off('message', record);
      }
    });
    replacement.socket.close();
    await until(
      () => !second.state?.players.has(firstJoined.playerId),
      () =>
        JSON.stringify({
          replacementClose: replacement.closeInfo,
          viewerClose: second.closeInfo,
          peerEpoch: second.state?.players.get(firstJoined.playerId)?.epoch,
          recentWorkerLog: log.slice(-3000),
        }),
    );
    client.disconnect();

    second.send({ type: 'TRAVEL', target: { zoneId: 'A04' } });
    assert.equal((await second.next('TRAVEL_RESULT')).accepted, true);
    second.send({ type: 'REQUEST_SIT', chairId, requestId: 'after-cleanup' });
    assert.equal((await second.next('CHAIR_RESULT')).accepted, true);

    const coffeeMachine = OFFICE_MAP_DATA.interactables.find((entry) => entry.kind === 'coffee-machine')!;
    const coffeeAnchor = OFFICE_MAP_DATA.zoneAnchors.find((entry) => entry.zoneId === coffeeMachine.zoneId)!;
    assert.equal(coffeeAnchor.zoneId, 'A04');
    const coffeeKey = crypto.randomUUID();
    second.send({ type: 'OFFICE_PROP', key: coffeeKey, action: { type: 'coffee' } });
    const coffee = await second.next('OFFICE_PROP_RESULT');
    assert.equal(coffee.key, coffeeKey);
    assert.equal(
      coffee.ok,
      Math.hypot(coffeeMachine.x - chair.x, coffeeMachine.z - chair.z) <= coffeeMachine.interactRadius + 0.25,
    );

    await t.test('administrators can manage employee accounts, avatars, roles, and active sessions', async () => {
      const directory = '/api/admin/employees';
      const fields: EmployeeFields & { password: string } = {
        username: 'New.Analyst',
        displayName: 'Tú Analyst',
        department: 'Data Office',
        jobTitle: 'Data Analyst',
        role: 'employee',
        status: 'active',
        avatarPresetId: 'thao',
        clothingColorId: 'coral',
        password: 'new-analyst-initial-passphrase',
      };
      const create = (session?: string) => api(directory, { method: 'POST', cookie: session, body: fields });
      assert.equal((await create()).status, 401);
      assert.equal((await create(guest)).status, 403);
      assert.equal((await create(cookie(colleague))).status, 403);
      assert.equal(
        (
          await api(directory, {
            method: 'POST',
            cookie: adminCookie,
            body: fields,
            headers: { Origin: 'https://other.test' },
          })
        ).status,
        403,
      );
      assert.equal(
        (await api(directory, { method: 'POST', cookie: adminCookie, body: { ...fields, password: 'short' } })).status,
        400,
      );

      const created = await create(adminCookie);
      assert.equal(created.status, 201, JSON.stringify(created.data));
      const { employee: record } = created.data;
      assert.equal(record.username, 'new.analyst');
      assert.equal(record.revision, 0);
      assert.deepEqual(record.roles, ['employee']);
      assert.equal((await create(adminCookie)).data.error.code, 'USERNAME_TAKEN');
      const path = `${directory}/${encodeURIComponent(record.id)}`;
      const patch = (body: object, session = adminCookie) => api(path, { method: 'PATCH', body, cookie: session });
      const reset = (body: object, session = adminCookie) =>
        api(path + '/reset-password', { method: 'POST', body, cookie: session });
      assert.equal((await patch({ revision: 0, role: 'admin' }, guest)).status, 403);
      assert.equal(
        (await reset({ revision: 0, password: 'attempted-reset-passphrase' }, cookie(colleague))).status,
        403,
      );
      assert.equal((await patch({ revision: 0, role: 'guest' })).status, 400);
      const firstPage = await api(directory + '?page=1&pageSize=1', { cookie: adminCookie });
      const secondPage = await api(directory + '?page=2&pageSize=1', { cookie: adminCookie });
      assert.equal(firstPage.data.total, 3);
      assert.notEqual(firstPage.data.employees[0].id, secondPage.data.employees[0].id);
      const filtered = await api(directory + '?q=Analyst&role=employee&status=active&department=Data%20Office', {
        cookie: adminCookie,
      });
      assert.deepEqual(
        filtered.data.employees.map(({ id }) => id),
        [record.id],
      );
      assert.deepEqual(filtered.data.departments, ['Data Office']);
      assert.equal((await api(directory + '?q=%25', { cookie: adminCookie })).data.total, 0);
      assert.equal((await api(directory + '?pageSize=51', { cookie: adminCookie })).status, 400);
      assert.doesNotMatch(JSON.stringify({ created: created.data, list: filtered.data }), /password|pbkdf2/i);

      const signIn = (username: string, password = fields.password) =>
        api('/api/auth/login', { method: 'POST', body: { username, password } });
      const signedIn = await signIn(record.username);
      assert.equal(signedIn.status, 200);
      assert.equal(signedIn.data.user.avatarPresetId, 'thao');
      assert.equal(signedIn.data.user.clothingColorId, 'coral');
      const accountCookie = cookie(signedIn);
      const player = new RoomSocket(origin, accountCookie);
      sockets.push(player);
      assert.equal((await player.join({})).playerId, record.id);
      await until(() => second.state?.players.get(record.id)?.avatarPresetId === 'thao');
      assert.equal((await api('/api/players/me/profile', { cookie: accountCookie })).data.profile.playerId, record.id);

      const renamed = await patch({
        revision: 0,
        username: 'data.analyst',
        displayName: 'Tú Data',
        jobTitle: 'Senior Analyst',
      });
      assert.equal(renamed.status, 200, JSON.stringify(renamed.data));
      assert.equal(renamed.data.employee.revision, 1);
      assert.equal(renamed.data.employee.jobTitle, 'Senior Analyst');
      const [conflict, restore] = await Promise.all([
        patch({ revision: 0, status: 'deactivated' }),
        api('/api/auth/session', { cookie: accountCookie }),
      ]);
      assert.equal(restore.data.user.displayName, 'Tú Data');
      assert.equal(conflict.data.error.code, 'EMPLOYEE_CONFLICT');
      const own = `${directory}/${encodeURIComponent(firstJoined.playerId)}`;
      assert.equal(
        (await api(own, { method: 'PATCH', cookie: adminCookie, body: { revision: 0, role: 'employee' } })).data.error
          .code,
        'OWN_ADMIN_ACCESS',
      );
      assert.equal(
        (await api(own, { method: 'PATCH', cookie: adminCookie, body: { revision: 0, status: 'suspended' } })).data
          .error.code,
        'OWN_ADMIN_ACCESS',
      );

      const promoted = await patch({ revision: 1, role: 'admin' });
      assert.deepEqual(promoted.data.employee.roles, ['employee', 'admin']);
      assert.equal(await player.close, 4401);
      assert.deepEqual((await api('/api/auth/session', { cookie: accountCookie })).data, { user: null });
      const promotedLogin = await signIn(renamed.data.employee.username);
      const elevatedCookie = cookie(promotedLogin);
      assert.equal((await api(directory + '?page=1', { cookie: elevatedCookie })).status, 200);
      const elevated = new RoomSocket(origin, elevatedCookie);
      sockets.push(elevated);
      await elevated.join();

      const suspended = await patch({ revision: 2, role: 'employee', status: 'suspended' });
      assert.equal(suspended.data.employee.status, 'suspended');
      assert.equal(await elevated.close, 4401);
      assert.equal((await api(directory, { cookie: elevatedCookie })).status, 401);
      assert.equal((await signIn('data.analyst')).status, 401);
      assert.equal((await patch({ revision: 3, status: 'deactivated' })).data.employee.status, 'deactivated');
      assert.equal((await signIn('data.analyst')).status, 401);
      assert.equal((await patch({ revision: 4, status: 'active' })).data.employee.status, 'active');

      const reactivatedCookie = cookie(await signIn('data.analyst'));
      const reactivated = new RoomSocket(origin, reactivatedCookie);
      sockets.push(reactivated);
      await reactivated.join();
      const password = 'new-analyst-replacement-passphrase';
      assert.equal((await reset({ revision: 5, password })).status, 200);
      assert.equal(await reactivated.close, 4401);
      assert.equal((await api('/api/players/me/profile', { cookie: reactivatedCookie })).status, 401);
      assert.equal((await signIn('data.analyst')).status, 401);
      const newLogin = await signIn('data.analyst', password);
      assert.equal(newLogin.status, 200);
      assert.equal(newLogin.data.user.id, record.id);
      assert.deepEqual(newLogin.data.user.roles, ['employee']);
      const audit = (await api('/api/office/world', { cookie: adminCookie })).data.world.auditLogs;
      assert.ok(audit.some((entry) => entry.action === 'admin.employee.create'));
      assert.ok(
        audit.some(
          (entry) => entry.action === 'admin.employee.password_reset' && entry.actorId === firstJoined.playerId,
        ),
      );
      assert.doesNotMatch(JSON.stringify(audit), /passphrase|pbkdf2/i);
    });

    assert.equal((await api('/api/auth/logout', { method: 'POST', cookie: guest })).status, 200);
    assert.equal(await second.close, 4401);
    assert.deepEqual((await api('/api/auth/session', { cookie: guest })).data, { user: null });
    assert.equal((await api('/api/players/me/profile', { cookie: guest })).status, 401);
    const visitor = await api('/api/auth/guest', { method: 'POST', body: { ...avatar, displayName: 'Guest Access' } });
    assert.equal(visitor.status, 200, log);
    const visitorRoom = new RoomSocket(origin, cookie(visitor));
    sockets.push(visitorRoom);
    await visitorRoom.join();
    assert.equal(
      (await api('/api/office/world', { method: 'PATCH', cookie: adminCookie, body: { guestAccessEnabled: false } }))
        .status,
      200,
    );
    assert.equal(await visitorRoom.close, 4401);
    assert.equal((await changeAppearance(cookie(visitor), { hasHeadphones: true })).status, 403);
    assert.doesNotMatch(log, /Unhandled API error|\[wrangler:error\]/);
  },
);
