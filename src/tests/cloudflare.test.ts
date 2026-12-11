import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { resolveConfig } from 'vite';
import { createAuthAdapter } from '../app/authAdapter';
import { createPersistenceAdapter } from '../app/persistenceAdapter';
import { resolveRuntimeMode, runtimeMode } from '../app/runtimeMode';
import { createOfficeNetwork } from '../app/runtimeNetwork';
import { CloudflareAuthAdapter } from '../infrastructure/cloudflare/auth/CloudflareAuthAdapter';
import { CloudflareApiError } from '../infrastructure/cloudflare/api';
import { CLOUDFLARE_REST_ENDPOINTS } from '../../shared/http/officeEndpoints';
import { MultiplayerEngine } from '../multiplayer/MultiplayerEngine';
import { PartySocketTransport } from '../multiplayer/transport/PartySocketTransport';
import { CloudflarePersistenceAdapter } from '../infrastructure/cloudflare/persistence/CloudflarePersistenceAdapter';
import { LocalAuthAdapter } from '../infrastructure/persistence/LocalAuthAdapter';
import { LocalPersistenceAdapter } from '../infrastructure/persistence/LocalPersistenceAdapter';
import { hasAssetSignature, MAX_ASSET_BYTES, validateAssets } from '../../scripts/build/validate-assets';

test('Local is the default runtime and selects the existing local adapters', () => {
  assert.equal(runtimeMode, 'local');
  assert.equal(resolveRuntimeMode(), 'local');
  assert.equal(resolveRuntimeMode('invalid'), 'local');
  assert.ok(createAuthAdapter() instanceof LocalAuthAdapter);
  assert.ok(createPersistenceAdapter() instanceof LocalPersistenceAdapter);
  assert.equal(createOfficeNetwork().mode, 'local-mock');
});

test('Cloudflare selects all three adapters and the default office room', () => {
  const mode = resolveRuntimeMode('cloudflare');
  assert.ok(createAuthAdapter(mode) instanceof CloudflareAuthAdapter);
  assert.ok(createPersistenceAdapter(mode) instanceof CloudflarePersistenceAdapter);
  const network = createOfficeNetwork(mode);
  assert.ok(network instanceof MultiplayerEngine);
  assert.equal(network.mode, 'multiplayer');
  for (const roomId of [undefined, 'office'] as const) {
    const https = new PartySocketTransport(roomId, () => 'https://example.test');
    assert.equal(https.websocketUrl, 'wss://example.test/api/rooms/office/ws');
    assert.equal(
      new PartySocketTransport(undefined, () => 'http://localhost:8787').websocketUrl,
      'ws://localhost:8787/api/rooms/office/ws',
    );
  }
});

test('a session body transport error retries the existing session read once', async (t) => {
  const user = {
    id: 'guest-qa',
    displayName: 'QA Guest',
    accountType: 'guest',
    roles: ['guest'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: 0,
  };
  const interruptedBody = new TypeError('connection closed during body read');
  const warn = t.mock.method(console, 'warn', (_message: string, _data: Record<string, unknown>) => {});
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    assert.equal(path, CLOUDFLARE_REST_ENDPOINTS.session);
    assert.equal(init.method, 'GET');
    assert.equal(init.credentials, 'same-origin');
    requests += 1;
    if (requests === 2) return Response.json({ user });
    return new Response(
      new ReadableStream({
        pull(controller) {
          controller.error(interruptedBody);
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  });
  assert.deepEqual(await new CloudflareAuthAdapter().getCurrentSession(), user);
  assert.equal(requests, 2);
  assert.equal(warn.mock.callCount(), 1);
  const [label, data] = warn.mock.calls[0].arguments;
  assert.equal(label, 'Office session read failed');
  assert.equal(data.phase, 'body');
  assert.equal(data.responseStatus, 200);
  assert.equal(data.attempt, 1);
  assert.equal(data.cause, 'type-error');
  assert.ok(typeof data.elapsedMs === 'number' && Number.isFinite(data.elapsedMs) && data.elapsedMs >= 0);
  assert.doesNotMatch(JSON.stringify(data), /connection closed|QA Guest|guest-qa/);
});

test('a second transport failure keeps its cause and ends session restoration', async (t) => {
  const timeout = new DOMException('session response timed out', 'TimeoutError');
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw timeout;
  });
  await assert.rejects(new CloudflareAuthAdapter().getCurrentSession(), (error: unknown) => {
    assert.ok(error instanceof CloudflareApiError);
    assert.equal(error.code, 'NETWORK_ERROR');
    assert.equal(error.cause, timeout);
    return true;
  });
  assert.equal(fetch.mock.callCount(), 2);
});

test('session restoration leaves malformed JSON and invalid user data as response errors', async (t) => {
  const warn = t.mock.method(console, 'warn', (_message: string, _data: Record<string, unknown>) => {});
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{'));
  const auth = new CloudflareAuthAdapter();
  await assert.rejects(auth.getCurrentSession(), (error: unknown) => {
    assert.ok(error instanceof CloudflareApiError);
    assert.equal(error.code, 'INVALID_RESPONSE');
    assert.ok(error.cause instanceof SyntaxError);
    return true;
  });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(warn.mock.calls[0].arguments[1].phase, 'decode');
  assert.equal(warn.mock.calls[0].arguments[1].responseStatus, 200);
  assert.equal(warn.mock.calls[0].arguments[1].cause, 'syntax-error');
  fetch.mock.mockImplementation(async () => Response.json({ user: 'invalid' }));
  await assert.rejects(auth.getCurrentSession(), { code: 'INVALID_RESPONSE' });
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(warn.mock.calls[1].arguments[1].phase, 'schema');
  fetch.mock.mockImplementation(async () => Response.json({ user: null }));
  assert.equal(await auth.getCurrentSession(), null);
  assert.equal(fetch.mock.callCount(), 3);
  fetch.mock.mockImplementation(async () =>
    Response.json({ error: { code: 'UNAUTHORIZED', message: 'Session expired' } }, { status: 401 }),
  );
  assert.equal(await auth.getCurrentSession(), null);
  assert.equal(fetch.mock.callCount(), 4);
  assert.equal(warn.mock.callCount(), 2);
});

test('Vite keeps local builds separate from the assets directory served by Wrangler', async () => {
  const local = await resolveConfig({}, 'build', 'production');
  const cloudflare = await resolveConfig({ mode: 'cloudflare' }, 'build', 'production');

  assert.equal(local.build.outDir, 'dist-local');
  assert.equal(cloudflare.build.outDir, 'dist');
});

test('asset validation checks formats, file count, duplicates, and hard size limits', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'xbrain-assets-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cases = {
    'test.glb': Buffer.from('glTF'),
    'test.webp': Buffer.from('RIFF\0\0\0\0WEBP'),
    'test.ktx2': Buffer.from('ab4b5458203230bb0d0a1a0a', 'hex'),
  };
  for (const [file, data] of Object.entries(cases)) {
    writeFileSync(join(root, file), data);
    assert.equal(hasAssetSignature(file.slice(4), data), true);
    assert.equal(hasAssetSignature(file.slice(4), Buffer.alloc(12)), false);
  }
  assert.deepEqual(validateAssets(root), { count: 3, errors: [], warnings: [] });
  writeFileSync(join(root, 'unsupported.exe'), '');
  writeFileSync(join(root, 'bad.webp'), 'RIFF');
  writeFileSync(join(root, 'Test.glb'), cases['test.glb']);
  truncateSync(join(root, 'test.ktx2'), MAX_ASSET_BYTES + 1);
  const { errors } = validateAssets(root, { maxFiles: 3 });
  for (const expected of [
    /unsupported extension/,
    /invalid .webp signature/,
    /duplicate/,
    /exceeds 25 MiB/,
    /exceeding the limit/,
  ]) {
    assert.ok(
      errors.some((error) => expected.test(error)),
      errors.join('\n'),
    );
  }
});
