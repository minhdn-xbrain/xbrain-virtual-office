import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test('manual office login waits for the existing browser session check', { timeout: 90_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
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
