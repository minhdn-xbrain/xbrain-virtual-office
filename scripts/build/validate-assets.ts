import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAX_ASSET_FILES = 20_000;
export const MAX_ASSET_BYTES = 25 * 1024 * 1024;
export const ASSET_WARNING_BYTES = 20 * 1024 * 1024;

const extensions = new Set(['.glb', '.webp', '.ktx2', '.png', '.jpg', '.avif', '.ogg', '.mp3', '.json']);
const ktx2Magic = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);

export function hasAssetSignature(extension: string, bytes: Buffer): boolean {
  switch (extension) {
    case '.glb':
      return bytes.subarray(0, 4).equals(Buffer.from('glTF'));
    case '.webp':
      return bytes.subarray(0, 4).equals(Buffer.from('RIFF')) && bytes.subarray(8, 12).equals(Buffer.from('WEBP'));
    case '.ktx2':
      return bytes.subarray(0, 12).equals(ktx2Magic);
    default:
      return true;
  }
}

export function validateAssets(root: string, { dist = false, maxFiles = MAX_ASSET_FILES } = {}) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const names = new Set<string>();
  let count = 0;

  function scan(directory: string): void {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const filename = join(directory, entry.name);
      const name = relative(root, filename).split(sep).join('/');
      if (entry.name === '.gitkeep' || (dist && ['.assetsignore', '_headers', '_redirects'].includes(name))) continue;
      if (entry.isDirectory()) {
        scan(filename);
        continue;
      }
      if (!entry.isFile()) {
        errors.push(`${name} is not a regular file`);
        continue;
      }
      count++;
      const canonicalName = name.normalize('NFC').toLowerCase();
      if (names.has(canonicalName)) errors.push(`${name} duplicates another asset path`);
      names.add(canonicalName);
      const extension = extname(name).toLowerCase();
      if (!dist && !extensions.has(extension)) errors.push(`${name} uses an unsupported extension`);
      const { size } = statSync(filename);
      if (size > MAX_ASSET_BYTES) errors.push(`${name} exceeds 25 MiB (${size} bytes)`);
      else if (size >= ASSET_WARNING_BYTES) warnings.push(`${name} is larger than the 20 MiB warning threshold`);
      if (['.glb', '.webp', '.ktx2'].includes(extension)) {
        const bytes = Buffer.alloc(12);
        const fd = openSync(filename, 'r');
        try {
          if (!hasAssetSignature(extension, bytes.subarray(0, readSync(fd, bytes, 0, bytes.length, 0)))) {
            errors.push(`${name} has an invalid ${extension} signature`);
          }
        } finally {
          closeSync(fd);
        }
      }
    }
  }

  if (existsSync(root)) scan(root);
  else errors.push(`Asset directory does not exist: ${root}`);
  if (count > maxFiles) errors.push(`Found ${count} assets, exceeding the limit of ${maxFiles}`);
  return { count, errors, warnings };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dist = process.argv.includes('--dist');
  const roots = [{ path: 'public/assets', dist: false }, ...(dist ? [{ path: 'dist', dist: true }] : [])];
  for (const root of roots) {
    const result = validateAssets(root.path, root);
    console.log(`${root.path} · ${result.count} files`);
    for (const warning of result.warnings) console.warn(warning);
    for (const error of result.errors) console.error(error);
    if (result.errors.length) process.exitCode = 1;
  }
}
