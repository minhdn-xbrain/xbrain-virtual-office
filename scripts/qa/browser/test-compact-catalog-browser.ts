import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

test(
  'compact commerce starts with browsing and restores the selected item on return',
  { timeout: 120_000 },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 768, height: 1024 }, hasTouch: true });
    await page.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill('minh');
    await page.locator('#employee-password').fill('minh123');
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.getByTestId('dock-office-menu-btn').tap();
    await page.getByTestId('hud-open-shop-btn').tap();

    for (const viewport of [
      { width: 768, height: 1024 },
      { width: 1280, height: 640 },
    ]) {
      await page.setViewportSize(viewport);
      for (const section of ['shop', 'inventory']) {
        await page.getByTestId(`shop-tab-${section}`).click();
        const detail = page.getByTestId(`${section}-preview-pane`);
        await detail.waitFor({ state: 'attached' });
        assert.equal(await detail.isVisible(), false, 'only the browse list renders visibly on entry');
        const item = page.getByTestId(`${section}-master-detail`).locator(`[data-testid^="${section}-item-"]`).first();
        if (viewport.width === 768) await item.tap();
        else await item.press('Enter');
        await detail.waitFor();
        assert.equal(await detail.evaluate((element: HTMLElement) => element === document.activeElement), true);
        await page.getByTestId(`${section}-back-to-browse`).press('Enter');
        await detail.waitFor({ state: 'hidden' });
        assert.equal(await item.evaluate((element: HTMLElement) => element === document.activeElement), true);
      }
    }
  },
);
