import test from 'node:test';
import { A03_MEETING_PROJECTOR } from '../../../src/world/map/officeMapData';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { pressIsometricWorldPoint } from './officeScenePointer';

const origin = readBrowserOrigin();

test('a guest can open A03 meeting notes from the edge of the projector screen', { timeout: 90_000 }, async (t) => {
  assertLocalBrowserOrigin(origin);
  const projector = A03_MEETING_PROJECTOR;
  const launch = await loadBrowserLauncher();
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript(() => {
    localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('#guest-display-name').fill('Projector QA Guest');
  await page.getByRole('button', { name: 'Vào văn phòng với tư cách Khách' }).click();
  await page.getByTestId('human-presence-count').waitFor();
  await page.getByTestId('zone-nav-trigger').click();
  await page.getByTestId('zone-nav-item-A03').click();
  await page.getByTestId('current-zone-label').filter({ hasText: /^A03/ }).waitFor();
  await page.waitForFunction(() => {
    const nameplate = document.querySelector('[data-testid="player-nickname-tag"]')?.getBoundingClientRect();
    const position = Number(document.body.dataset.playerPos?.split(',')[0]);
    return nameplate && position < -5 && Math.abs(nameplate.left + nameplate.width / 2 - window.innerWidth / 2) < 4;
  });
  await pressIsometricWorldPoint(page, { x: -10.5, y: 0, z: 4.75 }, false);
  await page.getByTestId('contextual-interact-hint').filter({ hasText: 'Mở ghi chú phòng họp' }).waitFor();

  await pressIsometricWorldPoint(
    page,
    { x: projector.x - projector.width * 0.4, y: projector.y, z: projector.z + 0.025 },
    false,
  );
  const notes = page.getByTestId('modal-meeting-notes');
  await notes.waitFor({ state: 'visible', timeout: 8_000 });
  const content = notes.getByRole('region', { name: 'Nội dung ghi chú' });
  await notes.locator('button[aria-label="Đóng ghi chú phòng họp"]:focus').waitFor();
  await page.keyboard.press('Shift+Tab');
  await content.evaluate((button: HTMLElement) => {
    if (document.activeElement !== button) throw new Error('Shift+Tab should wrap to the scroll region');
  });
  await page.keyboard.press('Tab');
  await notes.locator('button[aria-label="Đóng ghi chú phòng họp"]:focus').waitFor();
  await notes.getByText('Đã hoàn thành', { exact: true }).first().waitFor({ state: 'attached' });
  await notes.getByText('Chưa hoàn thành', { exact: true }).first().waitFor({ state: 'attached' });
  await page.keyboard.press('Escape');
  await notes.waitFor({ state: 'hidden' });
  await page.locator('[data-testid="dock-office-menu-btn"]:focus').waitFor();
});
