import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { ACCEPTANCE_PREVIEW_ORIGIN } from '../../../worker/acceptance/previewHostGuard.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const named = new URL(ACCEPTANCE_PREVIEW_ORIGIN).hostname;
const alias = '00000000-xbrain-virtual-office.dangnhatminh09032002.workers.dev';
const temp = mkdtempSync(join(tmpdir(), 'xbrain-acceptance-guard-'));
const config = join(temp, 'wrangler.test.json');
const fakeDb = '00000000-0000-4000-8000-000000000001';
const assetsPath = join(temp, 'static');
const state = join(temp, 'local-data');
const wrangler = resolve(root, 'node_modules/wrangler/bin/wrangler.js');
const environment = {
  PATH: process.env.PATH,
  HOME: temp,
  XDG_CONFIG_HOME: temp,
  WRANGLER_SEND_METRICS: 'false',
  CI: 'true',
};

function launch(args) {
  return spawn(process.execPath, [wrangler, ...args, '--config', config], {
    cwd: temp,
    env: environment,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function sparePort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
}

function httpsLocal(port, host, path, config = {}) {
  return new Promise((done, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        servername: host,
        path,
        method: config.method ?? 'GET',
        // This only contacts the ephemeral loopback Worker with its local dev certificate.
        rejectUnauthorized: false,
        headers: { host, ...config.headers },
        timeout: 5000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }),
        );
      },
    );
    req.on('upgrade', (res, socket) => {
      socket.destroy();
      done({ status: res.statusCode, headers: res.headers, body: '' });
    });
    req.on('timeout', () => req.destroy(new Error('Local request timed out')));
    req.on('error', reject);
    req.end(config.body);
  });
}

let worker;
try {
  mkdirSync(join(assetsPath, 'assets'), { recursive: true });
  writeFileSync(join(assetsPath, 'index.html'), '<p>acceptance-local-html-marker</p>');
  writeFileSync(join(assetsPath, 'assets', 'bundle.js'), 'export const marker = "acceptance-local-js-marker";');
  writeFileSync(join(assetsPath, 'manifest.webmanifest'), '{"name":"acceptance-local-manifest-marker"}');
  writeFileSync(
    config,
    JSON.stringify({
      name: 'xbrain-acceptance-local-only',
      main: resolve(root, 'worker/acceptance/previewWorker.ts'),
      compatibility_date: '2026-07-15',
      compatibility_flags: ['nodejs_compat'],
      workers_dev: false,
      preview_urls: false,
      assets: {
        directory: assetsPath,
        binding: 'ASSETS',
        run_worker_first: true,
        not_found_handling: 'single-page-application',
      },
      vars: { OFFICE_BUSINESS_TIME_ZONE: 'Asia/Ho_Chi_Minh' },
      d1_databases: [
        {
          binding: 'DB',
          database_name: 'xbrain-local-test',
          database_id: fakeDb,
          migrations_dir: resolve(root, 'migrations'),
        },
      ],
      durable_objects: { bindings: [{ name: 'OFFICE_ROOM', class_name: 'OfficeRoomDurableObject' }] },
      migrations: [{ tag: 'v1', new_sqlite_classes: ['OfficeRoomDurableObject'] }],
    }),
  );

  const migrations = launch(['d1', 'migrations', 'apply', 'DB', '--local', '--persist-to', state]);
  let migrationOutput = '';
  migrations.stdout.on('data', (data) => {
    migrationOutput += data;
  });
  migrations.stderr.on('data', (data) => {
    migrationOutput += data;
  });
  const [migrationCode] = await once(migrations, 'exit');
  assert.equal(migrationCode, 0, migrationOutput);
  const port = await sparePort();
  worker = launch([
    'dev',
    '--local',
    '--ip',
    '127.0.0.1',
    '--port',
    String(port),
    '--inspector-port',
    '0',
    '--local-protocol',
    'https',
    '--persist-to',
    state,
    '--log-level',
    'warn',
  ]);
  let workerOutput = '';
  worker.stdout.on('data', (data) => {
    workerOutput += data;
  });
  worker.stderr.on('data', (data) => {
    workerOutput += data;
  });
  let ready;
  for (let attempt = 0; attempt < 100 && worker.exitCode === null; attempt++) {
    try {
      ready = await httpsLocal(port, named, '/api/health');
      break;
    } catch {
      await delay(150);
    }
  }
  assert.equal(ready?.status, 200, workerOutput + '\n' + JSON.stringify(ready));
  const sameOrigin = { Origin: ACCEPTANCE_PREVIEW_ORIGIN };
  const upgrade = {
    ...sameOrigin,
    Connection: 'Upgrade',
    Upgrade: 'websocket',
    'Sec-WebSocket-Version': '13',
    'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
  };
  for (let repeat = 0; repeat < 2; repeat++) {
    for (const [path, marker, headers] of [
      ['/', 'acceptance-local-html-marker', {}],
      ['/office/deep/link', 'acceptance-local-html-marker', { 'Sec-Fetch-Mode': 'navigate' }],
      ['/assets/bundle.js', 'acceptance-local-js-marker', {}],
      ['/manifest.webmanifest', 'acceptance-local-manifest-marker', {}],
    ]) {
      const allowed = await httpsLocal(port, named, path, { headers });
      assert.equal(allowed.status, 200, path);
      assert.ok(allowed.body.includes(marker), path);
      for (const method of ['GET', 'HEAD']) {
        const denied = await httpsLocal(port, alias, path, { headers, method });
        assert.equal(denied.status, 404, method + ' ' + path);
        assert.equal(denied.headers['cache-control'], 'no-store', path);
        assert.equal(denied.headers.location, undefined, path);
        assert.equal(denied.body, '', path);
      }
    }
  }
  const deniedAuth = await httpsLocal(port, alias, '/api/auth/guest', {
    method: 'POST',
    headers: sameOrigin,
    body: '{}',
  });
  const deniedApi = await httpsLocal(port, alias, '/api/health');
  assert.equal(deniedAuth.status, 404);
  assert.equal(deniedApi.status, 404);
  const auth = await httpsLocal(port, named, '/api/auth/guest', {
    method: 'POST',
    headers: { ...sameOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: 'Containment local only', avatarPresetId: 'minh', clothingColorId: 'sky' }),
  });
  assert.equal(auth.status, 200);
  const Cookie = auth.headers['set-cookie']?.[0]?.split(';')[0];
  assert.ok(Cookie, 'No local application cookie');
  const direct = await httpsLocal(port, named, '/api/rooms/office/ws', { headers: { ...upgrade, Cookie } });
  const wrongHost = await httpsLocal(port, alias, '/api/rooms/office/ws', { headers: { ...upgrade, Cookie } });
  assert.equal(direct.status, 101, 'Named 101 should reach the genuine local DO');
  assert.equal(wrongHost.status, 404, 'Authenticated upgrade on an alternate hostname must stop before the DO');
  console.log(
    'PASS local Wrangler guard: stable named or denied alias, root, cached/SPA navigation, asset/HEAD, manifest, API, native DO upgrade.',
  );
} finally {
  if (worker?.exitCode === null) {
    worker.kill('SIGTERM');
    await once(worker, 'exit');
  }
  rmSync(temp, { recursive: true, force: true });
}
