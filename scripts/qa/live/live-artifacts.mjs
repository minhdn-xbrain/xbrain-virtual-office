import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const RUN_NAME = /^run-[0-9TZ-]+-[a-f0-9-]{36}$/;

async function realDirectory(path) {
  await mkdir(path, { recursive: true });
  if (!(await lstat(path)).isDirectory()) throw new Error('Artifact directory must not be a symlink.');
}

export async function beginLiveArtifacts(repo, now = () => Date.now()) {
  const parent = join(repo, 'artifacts');
  await realDirectory(parent);
  const root = join(parent, 'playwright-live');
  await realDirectory(root);
  const dir = join(root, `run-${new Date(now()).toISOString().replace(/[.:]/g, '-')}-${randomUUID()}`);
  await mkdir(dir, { mode: 0o700 });

  return {
    dir,
    async finish(report) {
      await writeFile(join(dir, 'summary.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
      const completed = [];
      for (const entry of await readdir(root, { withFileTypes: true })) {
        if (!entry.isDirectory() || !RUN_NAME.test(entry.name)) continue;
        const path = join(root, entry.name);
        const started = (await lstat(path)).mtimeMs;
        if (now() - started >= WEEK_MS && path !== dir) {
          // An abandoned run expires too, but a fresh active run is never counted toward the cap.
          await rm(path, { recursive: true, force: true });
        } else {
          try {
            const marker = await lstat(join(path, 'summary.json'));
            if (marker.isFile()) completed.push({ path, time: marker.mtimeMs });
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
          }
        }
      }
      completed.sort((a, b) => b.time - a.time || b.path.localeCompare(a.path));
      for (const old of completed.filter(({ path }) => path !== dir).slice(4)) {
        await rm(old.path, { recursive: true, force: true });
      }
    },
  };
}
