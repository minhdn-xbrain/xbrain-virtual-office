import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

test('local browser QA retains port defaults, override normalization, and loopback-only validation', (t) => {
  const saved = process.env.XBRAIN_BROWSER_ORIGIN;
  t.after(() => {
    if (saved === undefined) delete process.env.XBRAIN_BROWSER_ORIGIN;
    else process.env.XBRAIN_BROWSER_ORIGIN = saved;
  });

  delete process.env.XBRAIN_BROWSER_ORIGIN;
  assert.equal(readBrowserOrigin(), 'http://127.0.0.1:4391');
  assert.equal(readBrowserOrigin(4388), 'http://127.0.0.1:4388');
  process.env.XBRAIN_BROWSER_ORIGIN = 'http://localhost:8787/path';
  assert.equal(readBrowserOrigin(), 'http://localhost:8787');
  assert.doesNotThrow(() => assertLocalBrowserOrigin(readBrowserOrigin()));
  for (const origin of ['http://localhost', 'https://localhost:4391', 'http://localhost.example:4391']) {
    assert.throws(() => assertLocalBrowserOrigin(origin));
  }
});

test('local browser QA forwards its Chromium executable, default flags, and full flag overrides', async (t) => {
  const saved = {
    XBRAIN_PLAYWRIGHT_MODULE: process.env.XBRAIN_PLAYWRIGHT_MODULE,
    XBRAIN_CHROME: process.env.XBRAIN_CHROME,
  };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  process.env.XBRAIN_PLAYWRIGHT_MODULE =
    'data:text/javascript,export const chromium = { launch: async (options) => options };';
  process.env.XBRAIN_CHROME = '/test/chromium';
  const launch = await loadBrowserLauncher();
  assert.deepEqual(await launch(), {
    executablePath: '/test/chromium',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  assert.deepEqual(await launch(['--disable-webgl']), {
    executablePath: '/test/chromium',
    args: ['--disable-webgl'],
  });
});
