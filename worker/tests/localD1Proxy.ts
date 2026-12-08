import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { getPlatformProxy, unstable_readConfig } from 'wrangler';

export async function getLocalD1Proxy(scratch: string) {
  const config = unstable_readConfig({ config: resolve('wrangler.jsonc') });
  const database = config.d1_databases.find(({ binding }) => binding === 'DB');
  assert.ok(database, 'Wrangler configuration must define the DB binding');

  // The platform proxy runs a placeholder Worker, so only bind the D1 database these tests use.
  const configPath = join(scratch, 'wrangler.d1.json');
  await writeFile(
    configPath,
    JSON.stringify({ name: config.name, compatibility_date: config.compatibility_date, d1_databases: [database] }),
  );
  return getPlatformProxy<{ DB: D1Database }>({
    configPath,
    envFiles: [],
    remoteBindings: false,
    persist: { path: join(scratch, 'v3') },
  });
}
