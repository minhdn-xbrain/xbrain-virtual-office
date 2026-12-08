import assert from 'node:assert/strict';
import test from 'node:test';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;

test('Game Center traps Tab and restores its keyboard launcher', { timeout: 90_000 }, async (t) => {
  assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const { chromium } = await import(process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright');
  const browser = await chromium.launch({
    executablePath: process.env.XBRAIN_CHROME,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());

  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [1280, 850],
  ]) {
    await t.test(`${width}px`, async () => {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.locator('#guest-display-name').fill(`QA Game Focus ${width}`);
        await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách', exact: true }).click();
        await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });

        const launcher = page.getByTestId('dock-office-menu-btn');
        const opener = page.getByTestId('hud-open-gamecenter-btn');
        const dialog = page.getByTestId('game-center-modal');
        const close = dialog.getByTestId('close-gamecenter-btn');
        const footer = dialog.getByRole('button', { name: 'Đóng', exact: true });
        const assertFocused = async (control: typeof close, message: string) => {
          assert.equal(await control.evaluate((el: Element) => document.activeElement === el), true, message);
        };
        const open = async (modality: 'keyboard' | 'pointer') => {
          if (modality === 'keyboard') {
            await launcher.press('Enter');
            await opener.press('Enter');
          } else {
            await launcher.click();
            await opener.click();
          }
          await dialog.waitFor({ state: 'visible' });
          await opener.waitFor({ state: 'detached' });
          await assertFocused(close, 'Game Center initially focuses its Close button');
        };

        for (const modality of ['keyboard', 'pointer'] as const) {
          await open(modality);
          await page.keyboard.press('Shift+Tab');
          await assertFocused(footer, 'Shift+Tab wraps to the footer Close');
          await page.keyboard.press('Tab');
          await assertFocused(close, 'Tab wraps back to the header Close');

          await page.keyboard.press('Tab');
          await assertFocused(dialog.getByTestId('gamecenter-tab-gomoku'), 'interior Tab remains native');
          const leaderboard = dialog.getByTestId('gamecenter-tab-leaderboard');
          await leaderboard.press('Enter');
          assert.equal(await leaderboard.getAttribute('aria-selected'), 'true');
          await dialog.getByTestId('gamecenter-leaderboard').waitFor({ state: 'visible' });

          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          await assertFocused(launcher, 'Escape returns to the surviving office launcher');
          await page.keyboard.press('Tab');
          await assertFocused(page.getByTestId('dock-all-items-btn'), 'next Tab continues in the surrounding HUD');
        }

        await open('keyboard');
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Enter');
        await dialog.waitFor({ state: 'hidden' });
        await assertFocused(launcher, 'keyboard Close returns to the office launcher');

        await open('pointer');
        await close.click();
        await dialog.waitFor({ state: 'hidden' });
        assert.notEqual(await launcher.evaluate((el: Element) => document.activeElement === el), true);

        await open('pointer');
        await page.mouse.click(1, 1);
        await dialog.waitFor({ state: 'hidden' });
      } finally {
        await page.close();
      }
    });
  }
});
