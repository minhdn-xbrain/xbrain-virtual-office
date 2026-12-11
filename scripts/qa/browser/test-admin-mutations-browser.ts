import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import type { OfficeSnapshot } from '../../../src/kernel/ports/officeSave';
import { loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';

const origin = readBrowserOrigin();

test('admin asset changes and seasonal events persist and appear in the audit log', { timeout: 90_000 }, async (t) => {
  const launch = await loadBrowserLauncher();
  const { admin, employee } = await createOfficeAccountFixtures(origin);
  const browser = await launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const employeeLogin = await fetch(origin + api.login, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: employee.username, password: employee.password }),
  });
  assert.equal(employeeLogin.status, 200);
  const cookie = employeeLogin.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  const employeeSnapshot = async (): Promise<OfficeSnapshot> => {
    const response = await fetch(origin + api.snapshot, { headers: { Cookie: cookie } });
    assert.equal(response.status, 200);
    return response.json();
  };
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
  await page.locator('#employee-username').fill(admin.username);
  await page.locator('#employee-password').fill(admin.password);
  await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
  await page.getByTestId('hud-open-admin-console-btn').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Tài sản', exact: true }).click();
  const panel = dialog
    .locator('section')
    .filter({
      has: page.getByRole('heading', { name: 'Kiểm kê, cấp và thu hồi tài sản' }),
    })
    .last();
  await panel.getByLabel('Tên đăng nhập nhân viên').fill(employee.username);
  const reason = 'QA kiểm kê và trả lại trạng thái ban đầu';
  await panel.getByLabel('Lý do').fill(reason);
  const action = panel.getByLabel('Thao tác');
  const itemId = 'decor-mug-terracotta';
  const before = await employeeSnapshot();
  await action.selectOption('grant');
  await panel.getByRole('combobox', { name: /^Vật phẩm/ }).selectOption(itemId);
  const [grant] = await Promise.all([
    page.waitForResponse(
      (response: { url(): string; status(): number }) => response.url() === origin + api.submitCommand,
    ),
    panel.getByRole('button', { name: 'Xác nhận cấp' }).click(),
  ]);
  assert.equal(grant.status(), 200);
  assert.equal((await grant.json()).result.ok, true);
  await action.selectOption('inspect');
  await panel.getByRole('button', { name: 'Xem kho nhân viên' }).click();
  const asset = panel.getByRole('listitem').filter({ hasText: /Ly gốm.*× 1 · admin/ });
  await asset.waitFor();
  const granted = (await employeeSnapshot()).profile.inventoryAssets?.find((entry) => entry.itemId === itemId);
  assert.ok(granted && granted.quantity === 1);
  await asset.getByRole('button', { name: 'Chọn để thu hồi' }).click();
  assert.equal(await panel.getByLabel('ID lô hoặc bản thể').inputValue(), granted.assetId);
  await panel.getByRole('button', { name: 'Xác nhận thu hồi' }).click();
  await asset.waitFor({ state: 'hidden' });
  const returned = await employeeSnapshot();
  assert.deepEqual(returned.profile.inventoryAssets, before.profile.inventoryAssets);
  assert.equal(returned.profile.walletBalance, before.profile.walletBalance);

  await dialog.getByRole('button', { name: 'Sự kiện & Nhật ký' }).click();
  const events = page.getByTestId('admin-events-tab');
  const enable = events.getByRole('button', { name: 'Kích hoạt Giáng Sinh' });
  const end = events.getByRole('button', { name: 'Kết thúc sự kiện' });
  await enable.click();
  await events.getByRole('button', { name: 'Kích hoạt Giáng Sinh', pressed: true }).waitFor();
  assert.equal((await employeeSnapshot()).world.activeSeasonalEvent, 'christmas');
  await end.click();
  await events.getByRole('button', { name: 'Kết thúc sự kiện', pressed: true }).waitFor();
  assert.equal((await employeeSnapshot()).world.activeSeasonalEvent, 'normal');
  for (const action of ['asset-admin.grant', 'asset-admin.revoke']) {
    const entry = events.getByRole('listitem').filter({ hasText: action });
    await entry.waitFor();
    assert.match(await entry.innerText(), new RegExp(reason));
  }
  const seasonEntries = events.getByRole('listitem').filter({ hasText: 'admin.event.trigger' });
  for (const season of ['christmas', 'normal']) {
    await seasonEntries.filter({ hasText: `Sự kiện được chuyển thành ${season}` }).waitFor();
  }
});
