import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

test('a failed application chunk offers a recovery action that loads the welcome screen', async (t) => {
  const origin = readBrowserOrigin();
  assertLocalBrowserOrigin(origin);
  const browser = await (await loadBrowserLauncher())();
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(8_000);
  const shell = /\/(?:assets\/AppShell-[^/]+\.js|src\/app\/AppShell\.tsx)(?:\?.*)?$/;
  await page.route(shell, async (route: { abort(): Promise<void> }) => route.abort());
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Không thể tải văn phòng' }).waitFor();
  const retry = page.getByRole('button', { name: 'Tải lại văn phòng' });
  await retry.waitFor();
  await page.unroute(shell);
  await retry.press('Enter');
  await page.locator('#guest-display-name').waitFor();
});
