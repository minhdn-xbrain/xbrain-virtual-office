import { rmSync } from 'node:fs';

for (const artifact of ['dist', 'dist-local', 'server.js']) {
  rmSync(new URL(`../../${artifact}`, import.meta.url), { recursive: true, force: true });
}
