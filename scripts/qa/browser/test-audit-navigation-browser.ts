import assert from 'node:assert/strict';
import test from 'node:test';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();

test(
  'arcade board and Showcase tabs support keyboard navigation in a compact office',
  { timeout: 100_000 },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
    });
    await page.goto(origin + '/?autostart=1', { waitUntil: 'domcontentloaded' });

    const open = async (tool: string) => {
      await page.getByTestId('dock-office-menu-btn').press('Enter');
      await page.getByTestId(tool).press('Enter');
    };

    await open('hud-open-gamecenter-btn');
    const board = page.getByRole('grid', { name: 'Bàn cờ Caro' });
    await board.waitFor();
    assert.equal(await board.locator('button[tabindex="0"]').count(), 1);
    const first = page.getByTestId('gomoku-cell-0-0');
    const next = page.getByTestId('gomoku-cell-1-1');
    await first.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    assert.equal(await next.evaluate((cell: HTMLElement) => cell === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await board.evaluate((grid: HTMLElement) => grid.contains(document.activeElement)), false);
    assert.equal(
      await board.evaluate((grid: HTMLElement) => {
        const bounds = grid.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= window.innerWidth;
      }),
      true,
    );
    await page.keyboard.press('Escape');

    await open('hud-open-showcase-btn');
    const gallery = page.getByTestId('showcase-tab-gallery');
    const moments = page.getByTestId('showcase-tab-moments');
    await gallery.press('ArrowRight');
    assert.equal(await moments.evaluate((tab: HTMLElement) => tab === document.activeElement), true);
    assert.equal(await gallery.getAttribute('aria-selected'), 'true');
    await page.keyboard.press('Enter');
    const panel = page.getByRole('tabpanel', { name: /Khoảnh khắc văn phòng/ });
    await panel.waitFor();
    assert.equal(await panel.getAttribute('id'), await moments.getAttribute('aria-controls'));
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
  },
);
