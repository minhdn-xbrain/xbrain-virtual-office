import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();
const viewports = [
  { width: 390, height: 844, hasTouch: false },
  { width: 768, height: 1024, hasTouch: true },
  { width: 1280, height: 800, hasTouch: false },
  { width: 1440, height: 900, hasTouch: false },
];

test(
  'the Office menu is immediately usable with pointer and keyboard across viewport widths',
  { timeout: 180_000 },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());

    for (const { width, height, hasTouch } of viewports) {
      await t.test(`${width} × ${height}`, async () => {
        const viewport = { width, height };
        const page = await browser.newPage({ viewport, screen: viewport, hasTouch, reducedMotion: 'reduce' });
        try {
          await page.addInitScript(() => {
            localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
          });
          await page.goto(origin + '/?autostart=1', { waitUntil: 'domcontentloaded' });

          const opener = page.getByTestId('dock-office-menu-btn');
          const panel = page.getByTestId('workspace-dock');
          const buttons = panel.getByRole('button');
          const arcade = page.getByTestId('hud-open-gamecenter-btn');

          const assertPointerTargets = async () => {
            await panel.waitFor();
            const { fitsViewport, blockedLabels } = await panel.evaluate((menu: HTMLElement) => {
              const bounds = menu.getBoundingClientRect();
              const menuButtons = Array.from(menu.querySelectorAll('button'));
              return {
                fitsViewport:
                  bounds.left >= 0 &&
                  bounds.right <= window.innerWidth &&
                  bounds.top >= 0 &&
                  bounds.bottom <= window.innerHeight,
                blockedLabels: menuButtons
                  .filter((button) => {
                    const { left, top, width, height } = button.getBoundingClientRect();
                    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
                    return !button.contains(hit);
                  })
                  .map((button) => button.textContent?.trim()),
              };
            });
            assert.equal(await buttons.count(), 8);
            assert.deepEqual(
              blockedLabels,
              [],
              'opening exposes all eight action centers without scrolling or focusing',
            );
            assert.equal(fitsViewport, true, 'the whole menu fits within the viewport');
          };

          await (hasTouch ? opener.tap() : opener.click());
          await assertPointerTargets();
          await (hasTouch ? arcade.tap() : arcade.click());
          await page.getByTestId('game-center-modal').waitFor();
          await page.keyboard.press('Escape');
          await page.getByTestId('game-center-modal').waitFor({ state: 'hidden' });

          await opener.press('Enter');
          await assertPointerTargets();
          for (let index = 0; index < 8; index++) {
            assert.equal(
              await buttons.nth(index).evaluate((button: HTMLElement) => button === document.activeElement),
              true,
              `keyboard focus reaches Office action ${index + 1}`,
            );
            if (index < 7) await page.keyboard.press('Tab');
          }
          await page.keyboard.press('Escape');
          await panel.waitFor({ state: 'hidden' });
          assert.equal(await opener.evaluate((element: HTMLElement) => element === document.activeElement), true);
        } finally {
          await page.close();
        }
      });
    }
  },
);
