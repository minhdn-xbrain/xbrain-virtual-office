import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

test('HUD popovers return keyboard focus without stealing pointer focus', { timeout: 90_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const launchChromium = await loadBrowserLauncher();
  const browser = await launchChromium();
  t.after(() => browser.close());

  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1280, 800],
  ]) {
    await t.test(`${width}px`, async () => {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.locator('#guest-display-name').fill(`QA HUD Focus ${width}`);
        await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách', exact: true }).click();
        await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
        const focused = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
        const settings = page.getByTestId('settings-popover-trigger');
        const profile = page.getByTestId('profile-popover-trigger');
        const menu = page.getByTestId('dock-office-menu-btn');
        const menuPanel = page.getByTestId('workspace-dock');
        const settingsPanel = page.getByTestId('settings-popover');
        const profilePanel = page.getByTestId('profile-popover');
        if (width === 768) {
          const chatBounds = await page.getByTestId('office-chat-panel').boundingBox();
          const dockBounds = await page.getByTestId('bottom-dock').boundingBox();
          assert.ok(chatBounds && dockBounds);
          assert.ok(
            chatBounds.x + chatBounds.width + 6 <= dockBounds.x,
            'chat and quick tools have separate hit areas',
          );
        }
        const escapeFrom = async (panel: typeof profilePanel) => {
          await panel.getByRole('button').first().focus();
          assert.equal(await panel.evaluate((el: Element) => el.contains(document.activeElement)), true);
          await page.keyboard.press('Escape');
          await panel.waitFor({ state: 'hidden' });
        };
        await settings.press('Enter');
        const graphics = settingsPanel.getByTestId('graphics-preset-low');
        await graphics.press('Space');
        assert.equal(await graphics.getAttribute('aria-pressed'), 'true');
        assert.equal(await focused(), 'graphics-preset-low');
        await escapeFrom(settingsPanel);
        assert.equal(await focused(), 'settings-popover-trigger');
        await page.keyboard.press('Tab');
        assert.equal(await focused(), 'profile-popover-trigger');

        await page.keyboard.press('Space');
        await escapeFrom(profilePanel);
        assert.equal(await focused(), 'profile-popover-trigger');
        await page.keyboard.press('Tab');
        assert.equal(await focused(), 'hotbar-slot-1');

        for (const open of [() => menu.press('Enter'), () => menu.click()]) {
          await open();
          await menuPanel.waitFor({ state: 'visible' });
          assert.notEqual(await focused(), 'dock-office-menu-btn', 'opening leaves focus free for world input');
          await page.getByTestId('hud-open-profile-btn').focus();
          assert.equal(await focused(), 'hud-open-profile-btn');
          await page.keyboard.press('Escape');
          await menuPanel.waitFor({ state: 'hidden' });
          assert.equal(await focused(), 'dock-office-menu-btn', 'Escape restores the persistent Office opener');
          await page.keyboard.press('Tab');
          assert.equal(await focused(), 'dock-all-items-btn');
        }

        await menu.click();
        await menuPanel.waitFor({ state: 'visible' });
        await page.mouse.click(1, 1);
        await menuPanel.waitFor({ state: 'hidden' });
        assert.notEqual(
          await focused(),
          'dock-office-menu-btn',
          'outside click does not move focus back into the dock',
        );

        await menu.press('Enter');
        await page.getByTestId('hud-open-profile-btn').press('Enter');
        await page.getByTestId('hud-open-profile-btn').waitFor({ state: 'detached' });
        await escapeFrom(profilePanel);
        assert.equal(await focused(), 'dock-office-menu-btn');
        await page.keyboard.press('Tab');
        assert.equal(await focused(), 'dock-all-items-btn');

        await settings.press('Enter');
        await settingsPanel.waitFor({ state: 'visible' });
        await profile.click();
        await settingsPanel.waitFor({ state: 'hidden' });
        await profilePanel.waitFor({ state: 'visible' });
        assert.notEqual(await focused(), 'settings-popover-trigger');

        await escapeFrom(profilePanel);
        await settings.press('Enter');
        await settingsPanel.waitFor({ state: 'visible' });
        await settings.evaluate((el: HTMLButtonElement) => {
          el.disabled = true;
        });
        await escapeFrom(settingsPanel);
        assert.notEqual(await focused(), 'settings-popover-trigger');
        await settings.evaluate((el: HTMLButtonElement) => {
          el.disabled = false;
        });

        // A detached opener must not receive focus or prevent Escape dismissal.
        await settings.press('Enter');
        await settingsPanel.waitFor({ state: 'visible' });
        await settings.evaluate((el: Element) => el.remove());
        await escapeFrom(settingsPanel);
        assert.notEqual(await focused(), 'settings-popover-trigger');
      } finally {
        await page.close();
      }
    });
  }
});
