import { spawnSync } from 'node:child_process';

export const BUILD_PROVENANCE_FILE = 'build-provenance.json';
const fullRevision = /^[a-f0-9]{40}$/;

export function currentRevision(): string | undefined {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' });
  const revision = result.stdout?.trim();
  return result.status === 0 && revision && fullRevision.test(revision) ? revision : undefined;
}

export function cleanBuildRevision(): string | undefined {
  const status = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' });
  return status.status === 0 && !status.stdout.trim() ? currentRevision() : undefined;
}

export function verifyCloudflareBuild(contents: string, revision: string): void {
  let metadata: { runtime?: unknown; revision?: unknown } | null = null;
  try {
    metadata = JSON.parse(contents);
  } catch {
    // A missing or malformed stamp has the same recovery as a stale build.
  }
  if (!fullRevision.test(revision) || metadata?.runtime !== 'cloudflare' || metadata.revision !== revision) {
    throw new Error('Run bun run build:cloudflare from a clean checkout of the release revision before deployment.');
  }
}
