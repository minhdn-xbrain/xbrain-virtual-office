import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../../', import.meta.url));
const previewEntrypoint = 'worker/acceptance/previewWorker.ts';
export const acceptancePreviewName = 'develop-acceptance';
export const workerName = 'xbrain-virtual-office';

export function validateAcceptancePreviewShape(config, expectedDatabaseId) {
  assert.equal(config.name, workerName, 'Wrong Worker service');
  assert.match(
    expectedDatabaseId,
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
    'Confirm the dedicated Preview D1 ID first',
  );
  assert.equal(config.assets?.binding, 'ASSETS', 'Keep the existing application asset binding');
  assert.equal(config.assets?.not_found_handling, 'single-page-application', 'Preserve existing SPA behavior');
  assert.ok(config.assets?.directory, 'Assets directory missing');
  assert.ok(!config.previews?.assets, 'Cloudflare requires Preview assets settings at the top level');
  const previews = config.previews;
  assert.ok(previews, 'Explicit Preview resource bindings are required');
  assert.equal(previews.d1_databases?.length, 1, 'Only the dedicated Preview D1 must be bound');
  const [db] = previews.d1_databases;
  assert.equal(db.binding, 'DB', 'The dedicated DB binding is required');
  assert.ok(
    typeof db.database_id === 'string' && db.database_id.toLowerCase() === expectedDatabaseId.toLowerCase(),
    'Wrong Preview D1',
  );
  assert.ok(
    !config.d1_databases?.some((binding) => binding.database_id?.toLowerCase() === expectedDatabaseId.toLowerCase()),
    'Top-level D1 bindings must not point at the isolated Preview database',
  );
  assert.deepEqual(
    previews.durable_objects?.bindings,
    [{ name: 'OFFICE_ROOM', class_name: 'OfficeRoomDurableObject' }],
    'Only the native per-Preview OFFICE_ROOM Durable Object binding may be used',
  );
  assert.ok(!previews.services?.length, 'Cross-service Preview ingress/bindings are not validated');
}

export function guardedOverlay(source, expectedDatabaseId) {
  validateAcceptancePreviewShape(source, expectedDatabaseId);
  assert.ok(
    !source.assets.run_worker_first || Array.isArray(source.assets.run_worker_first),
    'Use the reviewed unguarded source config',
  );
  return {
    ...source,
    main: resolve(repo, previewEntrypoint),
    assets: { ...source.assets, run_worker_first: true },
  };
}

async function main() {
  const [inputPath, outputPath, requestedPreview, confirmedDatabase, ...extra] = process.argv.slice(2);
  assert.ok(
    inputPath && outputPath && requestedPreview && confirmedDatabase && !extra.length,
    'Usage: prepare-acceptance-preview.mjs <known-isolated-source-JSONC> <new .acceptance-preview-*.jsonc> develop-acceptance <dedicated-D1-UUID>',
  );
  assert.equal(requestedPreview, acceptancePreviewName, 'Wrong Preview target');
  const input = resolve(inputPath);
  const output = resolve(outputPath);
  assert.equal(
    dirname(input),
    dirname(output),
    'Keep relative asset and migration paths rooted at the input config location',
  );
  assert.match(
    basename(output),
    /^\.acceptance-preview-[a-z0-9-]+\.jsonc$/,
    'Refusing a default or tracked Wrangler config filename',
  );
  const { experimental_readRawConfig } = await import('wrangler');
  const read = (config) => {
    const parsed = experimental_readRawConfig({ config });
    assert.ok(!parsed.redirected, 'Wrangler configuration redirection is not allowed');
    return parsed.rawConfig;
  };
  const source = read(input);
  assert.equal(
    resolve(dirname(input), source.main),
    resolve(repo, 'worker/index.ts'),
    'Wrong original Worker entry point',
  );
  const result = guardedOverlay(source, confirmedDatabase);
  writeFileSync(output, JSON.stringify(result, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
  const effective = read(output);
  validateAcceptancePreviewShape(effective, confirmedDatabase);
  assert.equal(effective.assets.run_worker_first, true, 'Preview assets must unconditionally invoke Worker first');
  assert.equal(effective.main, resolve(repo, previewEntrypoint), 'Guarded Worker entry point missing');
  assert.deepEqual(effective, result, 'Unexpected outgoing configuration reparse');
  const sha256 = createHash('sha256').update(readFileSync(output)).digest('hex');
  console.log(
    JSON.stringify({
      worker: workerName,
      requestedPreview: acceptancePreviewName,
      main: previewEntrypoint,
      runWorkerFirst: true,
      sha256,
    }),
  );
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await main();
}
