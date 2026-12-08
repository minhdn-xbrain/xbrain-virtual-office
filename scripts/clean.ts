import { rmSync } from 'node:fs';

for (const artifact of ['dist', 'server.js']) {
  rmSync(new URL(`../${artifact}`, import.meta.url), { recursive: true, force: true });
}
