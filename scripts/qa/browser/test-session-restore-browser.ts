import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('manual office login waits for the existing browser session check', { timeout: 90_000 }, async (t) => {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const modulePath = process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright';
  const { chromium } = await import(modulePath);
  const browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(25_000);
  const requested = deferred();
  const release = deferred();
  await page.route('**/api/auth/session', async (route: { continue(): Promise<void> }) => {
    requested.resolve();
    await release.promise;
    await route.continue();
  });
  try {
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await requested.promise;
    const guestName = page.locator('#guest-display-name');
    const submit = page.locator('button[type="submit"]');
    assert.equal(
      (await submit.count()) > 0 && (await submit.first().isEnabled()),
      false,
      'manual login submit must not be interactive before the session response',
    );
    release.resolve();
    await guestName.fill('Browser QA Guest');
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
  } finally {
    release.resolve();
  }
});
