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
import { serverMessage, type RoomServerMessage } from '../../shared/multiplayer/protocol/messages';
import { ROOM_PROTOCOL_VERSION } from '../../shared/multiplayer/protocol/version';
import { createWorldReader, type WorldState } from '../../shared/multiplayer/schema/WorldState';
import { DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../shared/world/zone';
import type { PlayerProfileState } from '../../src/kernel/ports/officeSave';
import { hashPassword } from '../services/password';

const wrangler = resolve('node_modules/.bin/wrangler');
const bindings = { ...process.env, WRANGLER_SEND_METRICS: 'false' };

async function nextPort(): Promise<number> {
  const server = net.createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await new Promise<void>((done) => server.close(() => done()));
  return address.port;
}

type Envelope<K extends RoomServerMessage['type']> = Extract<RoomServerMessage, { type: K }>;

class WorldSocket {
  readonly socket: WebSocket;
  readonly messages: RoomServerMessage[] = [];
  state?: WorldState;

  constructor(origin: string, cookie: string) {
    this.socket = new WebSocket(origin.replace(/^http/, 'ws') + '/api/rooms/office/ws', {
      headers: { Cookie: cookie, Origin: origin },
    });
    const read = createWorldReader();
    this.socket.on('message', (data, binary) => {
      if (binary) {
        this.state = read(new Uint8Array(data as Buffer)).state;
      } else {
        this.messages.push(serverMessage.parse(JSON.parse(data.toString())));
      }
    });
  }

  async join() {
    if (this.socket.readyState !== WebSocket.OPEN) await once(this.socket, 'open');
    this.send({ type: 'JOIN_ROOM', profile: { avatarPresetId: 'minh', clothingColorId: 'sky' } });
    const snap = await this.next('ROOM_SNAPSHOT');
    await until(() => this.state?.players.has(snap.playerId));
    return snap;
  }

  send(payload: Record<string, unknown>) {
    this.socket.send(JSON.stringify({ v: ROOM_PROTOCOL_VERSION, ...payload }));
  }

  async next<K extends RoomServerMessage['type']>(type: K): Promise<Envelope<K>> {
    for (let i = 0; i < 160; i++) {
      const idx = this.messages.findIndex((m) => m.type === type);
      if (idx >= 0) return this.messages.splice(idx, 1)[0] as Envelope<K>;
      await delay(25);
    }
    throw new Error(`Timed out waiting for ${type}`);
  }
}

async function until(cond: () => unknown): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (cond()) return;
    await delay(25);
  }
  assert.ok(cond(), 'Timed out waiting for condition');
}

test(
  'Cloudflare Worker authoritative WorldObject vertical slice: place, replicate, collide, conflict, reload, remove',
  { timeout: 60_000 },
  async (t) => {
    assert.ok(existsSync('dist/index.html'), 'Run bun run build:cloudflare before Worker tests.');
    const stateDir = mkdtempSync(join(tmpdir(), 'xbrain-world-obj-'));
    t.after(() => rmSync(stateDir, { recursive: true, force: true }));

    const run = (args: string[]) => {
      const res = spawnSync(wrangler, args, { env: bindings, encoding: 'utf8' });
      assert.equal(res.status, 0, res.stderr || res.stdout);
    };
    run(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', stateDir]);

    const password = 'world-object-test-password';
    const hash = await hashPassword(password);
    run([
      'd1',
      'execute',
      'DB',
      '--local',
      '--persist-to',
      stateDir,
      '--command',
      `INSERT INTO employee_accounts
        (id, username, display_name, password_hash, is_admin, avatar_preset_id, clothing_color_id, created_at)
       VALUES
        ('builder-a', 'builder-a', 'Builder A', '${hash}', 0, 'minh', 'sky', 1),
        ('builder-b', 'builder-b', 'Builder B', '${hash}', 0, 'minh', 'sky', 1)`,
    ]);

    const port = await nextPort();
    const origin = `http://127.0.0.1:${port}`;
    const worker = spawn(
      wrangler,
      [
        'dev',
        '--local',
        '--ip',
        '127.0.0.1',
        '--port',
        String(port),
        '--inspector-port',
        '0',
        '--persist-to',
        stateDir,
      ],
      { env: bindings, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let log = '';
    worker.stdout.on('data', (c) => (log += c));
    worker.stderr.on('data', (c) => (log += c));
    const stopped = once(worker, 'exit');
    const sockets: WorldSocket[] = [];
    t.after(async () => {
      for (const s of sockets) s.socket.terminate();
      worker.kill();
      await stopped;
    });

    let healthy = false;
    for (let i = 0; i < 90 && worker.exitCode === null; i++) {
      healthy = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(800) }).then(
        (r) => r.ok,
        () => false,
      );
      if (healthy) break;
      await delay(100);
    }
    assert.ok(healthy, log);

    const login = async (username: string) => {
      const res = await fetch(origin + '/api/auth/login', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      assert.equal(res.status, 200);
      return res.headers.get('Set-Cookie')!.split(';')[0];
    };
    const guestLogin = async () => {
      const res = await fetch(origin + '/api/auth/guest', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName: 'Guest Viewer', avatarPresetId: 'minh', clothingColorId: 'sky' }),
      });
      assert.equal(res.status, 200);
      return res.headers.get('Set-Cookie')!.split(';')[0];
    };

    const cookieA = await login('builder-a');
    const cookieB = await login('builder-b');
    const cookieGuest = await guestLogin();

    const getQty = async (cookie: string, itemId: string) => {
      const res = await fetch(origin + '/api/players/me/profile', { headers: { Cookie: cookie } });
      const body = (await res.json()) as { profile: PlayerProfileState };
      return body.profile.inventory.find((i) => i.itemId === itemId)?.quantity ?? 0;
    };

    assert.equal(await getQty(cookieA, 'decor-cactus-mini'), 1);

    const sockA = new WorldSocket(origin, cookieA);
    const sockB = new WorldSocket(origin, cookieB);
    const sockGuest = new WorldSocket(origin, cookieGuest);
    sockets.push(sockA, sockB, sockGuest);
    await sockA.join();
    await sockB.join();
    await sockGuest.join();

    // 1. Guest cannot place an object
    sockGuest.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: {
        type: 'place-object',
        zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        definitionId: 'obj:decor-cactus-mini',
        itemId: 'decor-cactus-mini',
        position: { x: 13.5, y: 0, z: 7.5 },
        rotationQuarterTurns: 0,
      },
    });
    assert.equal((await sockGuest.next('WORLD_RESULT')).error, 'WORLD_FORBIDDEN');

    // 2. Invalid placement outside buildable region is rejected and preserves inventory
    sockA.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: {
        type: 'place-object',
        zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        definitionId: 'obj:decor-cactus-mini',
        itemId: 'decor-cactus-mini',
        position: { x: 11.5, y: 0, z: 9.0 },
        rotationQuarterTurns: 0,
      },
    });
    assert.equal((await sockA.next('WORLD_RESULT')).error, 'OUTSIDE_BUILDABLE_REGION');
    assert.equal(await getQty(cookieA, 'decor-cactus-mini'), 1);

    // 3. Valid placement consumes inventory, persists to D1, and replicates to Player B
    await delay(110);
    const placeKey = crypto.randomUUID();
    const placeAction = {
      type: 'place-object',
      zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
      definitionId: 'obj:decor-cactus-mini',
      itemId: 'decor-cactus-mini',
      position: { x: 13.5, y: 0, z: 7.5 },
      rotationQuarterTurns: 0,
    };
    sockA.send({ type: 'WORLD_ACTION', key: placeKey, action: placeAction });
    const placed = await sockA.next('WORLD_RESULT');
    assert.equal(placed.ok, true);
    assert.equal(placed.inventoryChanged, true);
    assert.ok(placed.objectId);
    const objectId = placed.objectId!;
    assert.equal(await getQty(cookieA, 'decor-cactus-mini'), 0);
    await until(() => sockB.state?.objects.has(objectId));
    assert.equal(sockB.state?.objects.get(objectId)?.x, 13.5);

    // 4. Duplicate idempotent replay returns ok without duplicating object
    await delay(110);
    sockA.send({ type: 'WORLD_ACTION', key: placeKey, action: placeAction });
    const replayed = await sockA.next('WORLD_RESULT');
    assert.equal(replayed.ok, true);
    assert.equal(replayed.objectId, objectId);
    assert.equal(sockB.state?.objects.size, 1);

    // 5. Non-owner Player B cannot move or remove Player A's object
    sockB.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: {
        type: 'remove-object',
        zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        objectId,
        expectedRevision: 1,
      },
    });
    assert.equal((await sockB.next('WORLD_RESULT')).error, 'WORLD_FORBIDDEN');

    // 6. Stale revision returns REVISION_CONFLICT
    await delay(110);
    sockA.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: {
        type: 'rotate-object',
        zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        objectId,
        expectedRevision: 99,
        rotationQuarterTurns: 1,
      },
    });
    assert.equal((await sockA.next('WORLD_RESULT')).error, 'REVISION_CONFLICT');

    // 7. Owner moves and rotates object -> replicated to Player B with revision 2
    await delay(110);
    sockA.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: {
        type: 'move-object',
        zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        objectId,
        expectedRevision: 1,
        position: { x: 14.0, y: 0, z: 8.0 },
        rotationQuarterTurns: 2,
      },
    });
    const moved = await sockA.next('WORLD_RESULT');
    assert.equal(moved.ok, true);
    assert.equal(moved.objectRevision, 2);
    await until(() => sockB.state?.objects.get(objectId)?.revision === 2);
    assert.equal(sockB.state?.objects.get(objectId)?.x, 14.0);
    assert.equal(sockB.state?.objects.get(objectId)?.rotationQuarterTurns, 2);

    // 8. Reconnect restores persisted WorldObject from D1
    sockA.socket.close(1000);
    const sockA2 = new WorldSocket(origin, cookieA);
    sockets.push(sockA2);
    await sockA2.join();
    await until(() => sockA2.state?.objects.get(objectId)?.revision === 2);
    assert.equal(sockA2.state?.zoneInstanceId, DEFAULT_OFFICE_ZONE_INSTANCE_ID);

    // 9. Owner removes object -> replicated removal and atomic inventory restore
    await delay(110);
    sockA2.send({
      type: 'WORLD_ACTION',
      key: crypto.randomUUID(),
      action: {
        type: 'remove-object',
        zoneInstanceId: DEFAULT_OFFICE_ZONE_INSTANCE_ID,
        objectId,
        expectedRevision: 2,
      },
    });
    const removed = await sockA2.next('WORLD_RESULT');
    assert.equal(removed.ok, true);
    assert.equal(removed.inventoryChanged, true);
    await until(() => !sockB.state?.objects.has(objectId));
    assert.equal(await getQty(cookieA, 'decor-cactus-mini'), 1);

    sockA2.socket.close(1000);
    const afterRemoval = new WorldSocket(origin, cookieA);
    sockets.push(afterRemoval);
    await afterRemoval.join();
    assert.equal(afterRemoval.state?.objects.has(objectId), false);
    assert.equal(await getQty(cookieA, 'decor-cactus-mini'), 1);
  },
);
