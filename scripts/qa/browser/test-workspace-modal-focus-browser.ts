import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

test('QA-003 workspace dialogs contain keyboard focus and restore their launcher', { timeout: 90_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launch = await loadBrowserLauncher();
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  await page.addInitScript(() => {
    localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
  await page.locator('#employee-username').fill(process.env.XBRAIN_BROWSER_USERNAME ?? 'minh');
  await page.locator('#employee-password').fill(process.env.XBRAIN_BROWSER_PASSWORD ?? 'minh123');
  await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
  const launcher = page.getByTestId('dock-office-menu-btn');

  for (const [name, tool, dialogId, closeId] of [
    ['Missions', 'living', 'living-office-modal', 'close-living-modal-btn'],
    ['My Desk', 'mydesk', 'desk-editor-modal', 'close-desk-editor-btn'],
  ]) {
    await t.test(name, async () => {
      const opener = page.getByTestId(`hud-open-${tool}-btn`);
      const dialog = page.getByTestId(dialogId);
      const close = dialog.getByTestId(closeId);
      const lastControl = dialog
        .locator(
          ':is(a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, [tabindex="0"]):not([tabindex="-1"]):visible',
        )
        .last();
      const open = async () => {
        await launcher.press('Enter');
        await opener.press('Enter');
        await dialog.waitFor();
        await opener.waitFor({ state: 'detached' });
      };
      const assertFocused = async (control: typeof close, message: string) => {
        assert.equal(await control.evaluate((el: Element) => document.activeElement === el), true, message);
      };

      await open();
      try {
        assert.equal(
          await dialog.evaluate((el: Element) => el.contains(document.activeElement)),
          true,
          'opening the dialog moves focus inside',
        );
        await assertFocused(close, 'opening the dialog focuses Close');

        await lastControl.focus();
        await page.keyboard.press('Tab');
        await assertFocused(dialog.getByRole('button').first(), 'Tab from the last control wraps to the first');
        await page.keyboard.press('Shift+Tab');
        await assertFocused(lastControl, 'Shift+Tab from the first control wraps to the last');

        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        await assertFocused(launcher, 'Escape restores the workspace launcher');

        await open();
        await page.keyboard.press('Enter');
        await dialog.waitFor({ state: 'hidden' });
        await assertFocused(launcher, 'activating Close restores the workspace launcher');
      } finally {
        if (await dialog.isVisible()) await close.click();
      }
    });
  }
});
