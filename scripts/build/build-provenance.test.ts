import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyCloudflareBuild } from './build-provenance';

const revision = 'a'.repeat(40);
const cloudflare = { revision, runtime: 'cloudflare' };

test('release requires a Cloudflare build from the requested clean revision', () => {
  assert.doesNotThrow(() => verifyCloudflareBuild(JSON.stringify(cloudflare), revision));
  for (const invalid of [
    '',
    'null',
    JSON.stringify({ ...cloudflare, revision: 'b'.repeat(40) }),
    JSON.stringify({ ...cloudflare, runtime: 'local' }),
    JSON.stringify({ ...cloudflare, revision: null }),
  ]) {
    assert.throws(() => verifyCloudflareBuild(invalid, revision), /bun run build:cloudflare/);
  }
});
