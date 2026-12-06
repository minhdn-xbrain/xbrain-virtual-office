import assert from 'node:assert/strict';
import { lstat, mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { beginLiveArtifacts } from '../lib/live-artifacts.mjs';

test('keeps at most five recent completed runs and leaves unrelated or active output alone', async (t) => {
  const repo = await mkdtemp(join(tmpdir(), 'xbrain-artifacts-'));
  t.after(() => rm(repo, { recursive: true, force: true }));
  const active = await beginLiveArtifacts(repo);
  const root = dirname(active.dir);
  const unrelated = join(root, 'keep-manual-reference');
  await mkdir(unrelated);
  await writeFile(join(unrelated, 'reference.txt'), 'keep');
  const old = await beginLiveArtifacts(repo);
  await old.finish({ ok: false });
  const oldDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  await utimes(old.dir, oldDate, oldDate);
  for (let i = 0; i < 6; i++) {
    const run = await beginLiveArtifacts(repo);
    await run.finish({ ok: true });
  }
  const entries = await readdir(root);
  assert.equal(entries.length, 7);
  assert.ok((await lstat(active.dir)).isDirectory());
  assert.ok((await lstat(unrelated)).isDirectory());
  await assert.rejects(lstat(old.dir), { code: 'ENOENT' });
});
