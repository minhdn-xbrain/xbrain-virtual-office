import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createAuthAdapter } from '../app/authAdapter';
import { createPersistenceAdapter } from '../app/persistenceAdapter';
import { resolveRuntimeMode, runtimeMode } from '../app/runtimeMode';
import { createOfficeNetwork } from '../app/runtimeNetwork';
import { CloudflareAuthAdapter } from '../infrastructure/cloudflare/auth/CloudflareAuthAdapter';
import { CloudflareNetworkAdapter } from '../infrastructure/network/CloudflareNetworkAdapter';
import { CloudflarePersistenceAdapter } from '../infrastructure/cloudflare/persistence/CloudflarePersistenceAdapter';
import { MockNetworkAdapter } from '../infrastructure/network/MockNetworkAdapter';
import { LocalAuthAdapter } from '../infrastructure/persistence/LocalAuthAdapter';
import { LocalPersistenceAdapter } from '../infrastructure/persistence/LocalPersistenceAdapter';
import { hasAssetSignature, MAX_ASSET_BYTES, validateAssets } from '../../scripts/validate-assets';

test('Local is the default runtime and selects the existing local adapters', () => {
  assert.equal(runtimeMode, 'local');
  assert.equal(resolveRuntimeMode(), 'local');
  assert.equal(resolveRuntimeMode('invalid'), 'local');
  assert.ok(createAuthAdapter() instanceof LocalAuthAdapter);
  assert.ok(createPersistenceAdapter() instanceof LocalPersistenceAdapter);
  assert.ok(createOfficeNetwork() instanceof MockNetworkAdapter);
});

test('Cloudflare selects all three adapters and the default office room', () => {
  const mode = resolveRuntimeMode('cloudflare');
  assert.ok(createAuthAdapter(mode) instanceof CloudflareAuthAdapter);
  assert.ok(createPersistenceAdapter(mode) instanceof CloudflarePersistenceAdapter);
  const network = createOfficeNetwork(mode);
  assert.ok(network instanceof CloudflareNetworkAdapter);
  assert.equal(network.roomId, 'office');
  for (const roomId of [undefined, 'office'] as const) {
    const https = new CloudflareNetworkAdapter({ roomId, origin: () => 'https://example.test' });
    assert.equal(https.websocketUrl, 'wss://example.test/api/rooms/office/ws');
    assert.equal(new CloudflareNetworkAdapter({ origin: () => 'http://localhost:8787' }).websocketUrl,
      'ws://localhost:8787/api/rooms/office/ws');
  }
});

test('Cloudflare default sends the latest changed transform at one-second intervals', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10_000 });
  class Socket extends EventTarget {
    readyState = 1;
    readonly sent: Array<{ type: string; transform?: { x: number } }> = [];
    send(payload: string) { this.sent.push(JSON.parse(payload)); }
    close() { this.readyState = 3; }
  }
  const socket = new Socket();
  const urls: string[] = [];
  const adapter = new CloudflareNetworkAdapter({
    origin: () => 'https://example.test',
    openSocket: (url) => {
      urls.push(url);
      // Only the browser WebSocket methods used by the adapter are needed here.
      return socket as unknown as WebSocket;
    },
  });
  t.after(() => adapter.disconnect());
  const connected = adapter.connect({
    playerId: 'local', nickname: 'Test', avatarPresetId: 'minh', clothingColorId: 'sky',
    spawnX: 0, spawnZ: 0, spawnYaw: 0,
  });
  assert.deepEqual(urls, ['wss://example.test/api/rooms/office/ws']);
  socket.dispatchEvent(new Event('open'));
  assert.equal(socket.sent[0].type, 'JOIN_ROOM');
  socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({
    v: 1, type: 'ROOM_SNAPSHOT', playerId: 'local', roomId: 'office', players: [], occupiedChairs: {}, onlineCount: 1,
  }) }));
  await connected;
  const movement = () => socket.sent.filter((entry) => entry.type === 'PLAYER_TRANSFORM').map((entry) => entry.transform?.x);
  adapter.updateLocalTransform(1, 0, 0, 0);
  t.mock.timers.tick(1);
  assert.deepEqual(movement(), [1]);
  adapter.updateLocalTransform(2, 0, 0, 0);
  adapter.updateLocalTransform(3, 0, 0, 0);
  t.mock.timers.tick(999);
  assert.deepEqual(movement(), [1]);
  t.mock.timers.tick(1);
  assert.deepEqual(movement(), [1, 3]);
  adapter.updateLocalTransform(3, 0, 0, 0);
  t.mock.timers.tick(2000);
  assert.deepEqual(movement(), [1, 3]);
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
  for (const expected of [/unsupported extension/, /invalid .webp signature/, /duplicate/, /exceeds 25 MiB/, /exceeding the limit/]) {
    assert.ok(errors.some((error) => expected.test(error)), errors.join('\n'));
  }
});
