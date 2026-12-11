import assert from 'node:assert/strict';
import test from 'node:test';
import { A01_ANNOUNCEMENT_BOARD } from '../../../src/world/map/officeMapData';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { faceReceptionEastWall, pressIsometricWorldPoint } from './officeScenePointer';

const origin = readBrowserOrigin();

test(
  'a guest can tap the edge of the A01 board and reopen it from the narrow touch HUD',
  { timeout: 90_000 },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const launchChromium = await loadBrowserLauncher();
    const browser = await launchChromium();
    t.after(() => browser.close());
    const tablet = { width: 768, height: 1024 };
    const page = await browser.newPage({ viewport: tablet, screen: tablet, hasTouch: true, reducedMotion: 'reduce' });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('#guest-display-name').fill('A01 Touch Guest');
    await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).tap();
    await page.getByTestId('human-presence-count').waitFor();
    await faceReceptionEastWall(page, true);
    const boardProp = A01_ANNOUNCEMENT_BOARD;
    // Touch the rendered board near its edge, outside the former hitbox.
    await pressIsometricWorldPoint(
      page,
      { x: boardProp.x - 0.05, y: boardProp.y, z: boardProp.z - boardProp.depth * 0.36 },
      true,
    );
    const board = page.getByTestId('shared-office-announcement');
    await board.waitFor({ state: 'visible', timeout: 25_000 });

    // Resize the open room to check the narrow layout without restarting the guest session.
    await page.setViewportSize({ width: 320, height: 568 });
    const dialog = page.getByRole('dialog', { name: 'Bảng thông báo công ty' });
    const close = dialog.getByRole('button', { name: 'Đóng bảng thông báo' });
    const footer = dialog.getByRole('button', { name: 'Đóng', exact: true });
    assert.equal(await close.evaluate((el: HTMLElement) => el.ownerDocument.activeElement === el), true);
    await footer.tap();
    await dialog.waitFor({ state: 'hidden' });

    const prompt = page.getByTestId('contextual-interact-hint').filter({ hasText: 'Xem thông báo' });
    await prompt.tap();
    await board.waitFor({ state: 'visible' });
    assert.equal(await close.evaluate((el: HTMLElement) => el.ownerDocument.activeElement === el), true);
    await footer.tap();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() =>
      Boolean(document.activeElement?.matches('[data-announcement-trigger], [data-testid="dock-office-menu-btn"]')),
    );
  },
);
