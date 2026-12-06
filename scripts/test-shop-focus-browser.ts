import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;

test('shop contains keyboard focus and restores it when dismissed', { timeout: 90_000 }, async (t) => {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const { chromium } = await import(process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright');
  const browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());

  const page = await browser.newPage();
  page.setDefaultTimeout(25_000);
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
  await page.locator('#employee-username').fill('admin');
  await page.locator('#employee-password').fill('admin123');
  await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();

  const office = page.getByTestId('dock-office-menu-btn');
  const shop = page.getByTestId('shop-inventory-modal');
  const headerClose = shop.getByTestId('close-shop-modal-btn');
  const footerClose = shop.getByRole('button', { name: 'Đóng', exact: true });
  const focusedTestId = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  const openShop = async () => {
    await office.click();
    await page.getByTestId('hud-open-shop-btn').press('Enter');
    await shop.waitFor({ state: 'visible' });
  };

  await openShop();
  assert.equal(await focusedTestId(), 'close-shop-modal-btn', 'enter focus inside the dialog');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await footerClose.evaluate((button: Element) => button === document.activeElement), true);
  await page.keyboard.press('Tab');
  assert.equal(await focusedTestId(), 'close-shop-modal-btn', 'forward Tab wraps back to the first control');
  await page.keyboard.press('Escape');
  await shop.waitFor({ state: 'hidden' });
  assert.equal(await focusedTestId(), 'dock-office-menu-btn', 'restore to the surviving office dock button');

  await openShop();
  await headerClose.click();
  await shop.waitFor({ state: 'hidden' });
  assert.equal(await focusedTestId(), 'dock-office-menu-btn');

  await openShop();
  await page.mouse.click(2, 2);
  await shop.waitFor({ state: 'hidden' });
  assert.equal(await focusedTestId(), 'dock-office-menu-btn');

  const inventory = page.getByTestId('dock-all-items-btn');
  await inventory.press('Enter');
  await shop.waitFor({ state: 'visible' });
  await footerClose.press('Enter');
  await shop.waitFor({ state: 'hidden' });
  assert.equal(await focusedTestId(), 'dock-all-items-btn', 'restore the persistent inventory opener itself');
});
