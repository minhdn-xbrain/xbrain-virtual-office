import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;

test('Admin dialog traps Tab and restores its opener on Escape', { timeout: 90_000 }, async (t) => {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  const admin = { username: 'browser-focus-admin', password: 'browser-focus-password-2026' };
  const seed = await fetch(origin + '/api/auth/bootstrap-admin', {
    method: 'POST',
    headers: {
      ...headers,
      Authorization: `Bearer ${process.env.FIRST_ADMIN_SECRET ?? 'xbrain-local-browser-test-secret'}`,
    },
    body: JSON.stringify({ ...admin, displayName: 'Focus QA Admin', avatarPresetId: 'minh', clothingColorId: 'sky' }),
  });
  assert.equal(seed.status, 201, 'use fresh disposable local D1 for this test');

  const { chromium } = await import(process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright');
  const browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1280, 850],
  ]) {
    await t.test(`${width}px`, async () => {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        const login = await page.request.post(origin + '/api/auth/login', { headers, data: admin });
        assert.equal(login.status(), 200, 'authenticate as a real local Admin');
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });

        const opener = page.getByTestId('hud-open-admin-console-btn');
        const dialog = page.getByTestId('admin-console-modal');
        const inner = dialog.getByRole('button', { name: 'Sự kiện & Nhật ký', exact: true });
        const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
        const escapeFromDialog = async () => {
          await dialog.waitFor({ state: 'visible' });
          await inner.press('Enter');
          assert.equal(await inner.getAttribute('aria-pressed'), 'true');
          assert.equal(await dialog.evaluate((el: Element) => el.contains(document.activeElement)), true);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
        };

        // Exercise native keyboard and mixed pointer/keyboard opener paths.
        for (const open of [() => opener.press('Enter'), () => opener.click()]) {
          await open();
          await escapeFromDialog();
          assert.equal(await focused(), 'hud-open-admin-console-btn');
          await page.keyboard.press('Tab');
          assert.equal(await focused(), 'profile-popover-trigger');
        }

        const close = dialog.getByRole('button', { name: 'Đóng Bảng điều khiển Quản trị' });
        await opener.press('Enter');
        await close.waitFor({ state: 'visible' });
        assert.equal(await close.evaluate((el: Element) => document.activeElement === el), true);
        const assertFocused = async (control: typeof close, message: string) => {
          assert.equal(await control.evaluate((el: Element) => document.activeElement === el), true, message);
        };
        const assertTabCycle = async (last: typeof close) => {
          await assertFocused(close, 'Close starts the tab sequence');
          await page.keyboard.press('Shift+Tab');
          await assertFocused(last, 'Shift+Tab from Close wraps to the last enabled control in Admin');
          await page.keyboard.press('Tab');
          await assertFocused(close, 'Tab from the last control wraps back to Close');
        };
        await assertTabCycle(dialog.getByRole('button', { name: 'Lưu & cập nhật bảng tin' }));
        await page.keyboard.press('Tab');
        await assertFocused(dialog.getByRole('button', { name: 'Cấu hình chung' }), 'interior order remains native');

        await inner.press('Enter');
        assert.equal(await inner.getAttribute('aria-pressed'), 'true');
        await close.focus();
        const broadcast = dialog.getByRole('button', { name: 'Phát thông báo' });
        await assertTabCycle(broadcast);

        // A disabled endpoint is no longer a candidate, even if the tab stays mounted.
        await broadcast.focus();
        await broadcast.evaluate((el: HTMLButtonElement) => {
          el.disabled = true;
          el.blur();
        });
        await page.keyboard.press('Tab');
        await assertFocused(close, 'Tab recovers focus lost when an Admin control becomes disabled');
        await assertTabCycle(dialog.getByRole('textbox', { name: 'Nội dung phát thông báo' }));
        await close.click();
        await dialog.waitFor({ state: 'hidden' });
        assert.notEqual(await focused(), 'hud-open-admin-console-btn');

        await opener.click();
        await dialog.waitFor({ state: 'visible' });
        await page.mouse.click(1, 1);
        await dialog.waitFor({ state: 'hidden' });
        assert.notEqual(await focused(), 'hud-open-admin-console-btn');

        await opener.press('Enter');
        await dialog.waitFor({ state: 'visible' });
        await opener.evaluate((el: HTMLButtonElement) => {
          el.disabled = true;
        });
        await escapeFromDialog();
        assert.notEqual(await focused(), 'hud-open-admin-console-btn');
        await opener.evaluate((el: HTMLButtonElement) => {
          el.disabled = false;
        });

        await opener.press('Enter');
        await dialog.waitFor({ state: 'visible' });
        await opener.evaluate((el: Element) => el.remove());
        await escapeFromDialog();
        assert.notEqual(await focused(), 'hud-open-admin-console-btn');
      } finally {
        await page.close();
      }
    });
  }
});
