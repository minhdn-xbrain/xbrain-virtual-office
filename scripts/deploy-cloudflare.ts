import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const config = readFileSync('wrangler.jsonc', 'utf8');
const databaseId = /"database_id"\s*:\s*"([^"]+)"/.exec(config)?.[1];
if (!databaseId || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId)) {
  console.error('Set the actual production D1 database ID in wrangler.jsonc before deployment.');
  process.exit(1);
}
if (!existsSync('dist/index.html')) {
  console.error('Run bun run build:cloudflare before deployment.');
  process.exit(1);
}
const git = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
const commit = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.GITHUB_SHA ?? git.stdout?.trim();
if (!commit || !/^[a-f0-9]{40}$/i.test(commit)) {
  console.error('A full Git commit SHA is required to tag the Worker version.');
  process.exit(1);
}
for (const args of [
  ['d1', 'migrations', 'apply', 'DB', '--remote'],
  ['deploy', '--keep-vars', '--tag', commit],
]) {
  const result = spawnSync('wrangler', args, { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
