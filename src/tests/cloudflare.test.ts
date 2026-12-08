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
