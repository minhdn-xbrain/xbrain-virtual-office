import assert from 'node:assert/strict';

export const SOFTWARE_WEBGL_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
] as const;

export function readBrowserOrigin(defaultPort = 4391): string {
  return new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:' + defaultPort).origin;
}

export function assertLocalBrowserOrigin(origin: string): void {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
}

// Some tests resolve Playwright before seeding fixtures, but launch Chromium afterward.
export async function loadBrowserLauncher() {
  const { chromium } = await import(process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright');
  return (args: readonly string[] = SOFTWARE_WEBGL_ARGS) =>
    chromium.launch({ executablePath: process.env.XBRAIN_CHROME, args: [...args] });
}
