import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultPlayerProfile } from '../../../shared/world/persistenceDefaults';
import { PROFILE_STORAGE_PREFIX } from '../../../src/infrastructure/persistence/storageSchema';
import { migrateInventoryAssets } from '../../../src/modules/inventory/domain/inventoryAssets';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();
const cloudflare = process.env.XBRAIN_BROWSER_RUNTIME === 'cloudflare';

test(
  'QA-005 My Desk labels each instance and retains the selected item after reload',
  { timeout: 90_000, skip: cloudflare },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const now = Date.now();
    const profile = createDefaultPlayerProfile('employee-minh', now);
    const assets = migrateInventoryAssets(profile.playerId, profile.inventory, 'starter');
    const starter = assets.find((asset) => asset.itemId === 'decor-cactus-mini');
    assert.ok(starter);
    const second = { ...starter, assetId: 'qa-second-cactus', acquiredAt: now + 1, enhancement: 2 };
    profile.inventoryAssets = [second, ...assets];

    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    await page.addInitScript(
      ({ key, value }: { key: string; value: string }) => {
        localStorage.setItem(key, value);
        localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
      },
      { key: PROFILE_STORAGE_PREFIX + profile.playerId, value: JSON.stringify(profile) },
    );
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill('minh');
    await page.locator('#employee-password').fill('minh123');
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();

    const openDesk = async () => {
      await page.getByTestId('dock-office-menu-btn').click();
      await page.getByTestId('hud-open-mydesk-btn').click();
    };
    await openDesk();
    await page.getByTestId('claim-desk-btn').click();
    const desk = page.getByTestId('desk-editor-modal');
    const selector = desk.getByRole('combobox', { name: 'Chọn bản thể Xương rồng mini sa mạc' });
    await selector.waitFor();
    assert.deepEqual(await selector.locator('option').allTextContents(), [
      'Bản thể mặc định',
      'Bản thể 1 · +0',
      'Bản thể 2 · +2',
    ]);
    await selector.selectOption({ label: 'Bản thể 2 · +2' });
    await desk.getByTestId('assign-decor-decor-cactus-mini').getByText('Đang ở ô này').waitFor();
    assert.equal(await selector.inputValue(), second.assetId);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openDesk();
    assert.equal(await selector.inputValue(), second.assetId);
  },
);

test('QA-006 office announcement describes the shared A01 bulletin', { timeout: 90_000 }, async (t) => {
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
  await page.locator('#employee-username').fill(process.env.XBRAIN_BROWSER_USERNAME ?? 'admin');
  await page.locator('#employee-password').fill(process.env.XBRAIN_BROWSER_PASSWORD ?? 'admin123');
  await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
  await page.getByTestId('hud-open-admin-console-btn').click();
  const announcement = page
    .locator('form')
    .filter({ has: page.getByRole('heading', { name: 'Thông báo văn phòng', exact: true }) });
  await announcement.waitFor();
  assert.equal(
    await announcement.locator('p').textContent(),
    'Nội dung được hiển thị trên Bảng thông báo A01 cho mọi người trong văn phòng.',
  );
});
