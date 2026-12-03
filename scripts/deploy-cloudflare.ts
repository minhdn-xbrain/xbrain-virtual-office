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
for (const args of [
  ['d1', 'migrations', 'apply', 'DB', '--remote'],
  ['deploy', '--keep-vars'],
]) {
  const result = spawnSync('wrangler', args, { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
