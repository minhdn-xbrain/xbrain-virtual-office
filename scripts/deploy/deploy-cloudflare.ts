import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { unstable_readConfig } from 'wrangler';
import { BUILD_PROVENANCE_FILE, cleanBuildRevision, verifyCloudflareBuild } from '../build/build-provenance';

const [target = 'prod', ...extraArgs] = process.argv.slice(2);
if ((target !== 'dev' && target !== 'prod') || extraArgs.length > 0) {
  console.error('Usage: bun run deploy:cloudflare [dev|prod]');
  process.exit(1);
}

const configPath = resolve('wrangler.jsonc');
const config = unstable_readConfig({ config: configPath, env: '' });
const prodDatabase = config.d1_databases.find(({ binding }) => binding === 'DB');
const devDatabase = config.previews?.d1_databases?.find(({ binding }) => binding === 'DB');
const database = target === 'dev' ? devDatabase : prodDatabase;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
if (!database?.database_id || !uuid.test(database.database_id)) {
  console.error(`Set the ${target} D1 database ID for the DB binding in wrangler.jsonc before deployment.`);
  process.exit(1);
}
if (target === 'dev' && database.database_id.toLowerCase() === prodDatabase?.database_id?.toLowerCase()) {
  console.error('Use separate D1 databases for dev and prod.');
  process.exit(1);
}

if (!existsSync('dist/index.html')) {
  console.error('Run bun run build:cloudflare before deployment.');
  process.exit(1);
}
const checkout = cleanBuildRevision();
const commit = process.env.WORKERS_CI_COMMIT_SHA ?? process.env.GITHUB_SHA ?? checkout;
if (!checkout || commit !== checkout) {
  console.error('Deploy from a clean checkout of the release revision.');
  process.exit(1);
}
try {
  const stamp = join('dist', BUILD_PROVENANCE_FILE);
  verifyCloudflareBuild(existsSync(stamp) ? readFileSync(stamp, 'utf8') : '', commit);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
const deployArgs =
  target === 'dev' ? ['preview', '--name', 'develop', '--tag', commit] : ['deploy', '--keep-vars', '--tag', commit];

function runWrangler(args: string[], path: string) {
  const result = spawnSync('wrangler', [...args, '--config', path, '--env='], { stdio: 'inherit' });
  if (result.error) console.error(result.error.message);
  return result.status ?? 1;
}

function migrateAndDeploy(migrationConfig: string) {
  const migrationStatus = runWrangler(['d1', 'migrations', 'apply', 'DB', '--remote'], migrationConfig);
  if (migrationStatus !== 0) return migrationStatus;
  return runWrangler(deployArgs, configPath);
}

if (target === 'prod') {
  process.exitCode = migrateAndDeploy(configPath);
} else {
  // D1 commands read top-level bindings, so derive a migration config from the Preview binding.
  const scratch = mkdtempSync(join(tmpdir(), 'xbrain-d1-'));
  try {
    const migrationConfig = join(scratch, 'wrangler.json');
    const root = dirname(configPath);
    writeFileSync(
      migrationConfig,
      JSON.stringify({
        account_id: config.account_id,
        d1_databases: [
          {
            ...database,
            migrations_dir: resolve(root, database.migrations_dir ?? 'migrations'),
            migrations_pattern: database.migrations_pattern && resolve(root, database.migrations_pattern),
          },
        ],
      }),
    );
    process.exitCode = migrateAndDeploy(migrationConfig);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
