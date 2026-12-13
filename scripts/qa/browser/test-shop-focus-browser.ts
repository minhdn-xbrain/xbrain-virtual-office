import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

test('shop contains keyboard focus and restores it when dismissed', { timeout: 90_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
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
  const lastControl = shop
    .locator(
      ':is(a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex="0"]):not([tabindex="-1"]):visible',
    )
    .last();
  const focusedTestId = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
  const openShop = async () => {
    await office.click();
    await page.getByTestId('hud-open-shop-btn').press('Enter');
    await shop.waitFor({ state: 'visible' });
  };

  await openShop();
  assert.equal(await focusedTestId(), 'close-shop-modal-btn', 'enter focus inside the dialog');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await lastControl.evaluate((button: Element) => button === document.activeElement), true);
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
  await headerClose.press('Enter');
  await shop.waitFor({ state: 'hidden' });
  assert.equal(await focusedTestId(), 'dock-all-items-btn', 'restore the persistent inventory opener itself');
});
