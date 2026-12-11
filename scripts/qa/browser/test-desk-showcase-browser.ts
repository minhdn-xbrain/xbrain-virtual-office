import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import type { OfficeCommandPayloads, OfficeSnapshot } from '../../../src/kernel/ports/officeSave';
import { loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';

const origin = readBrowserOrigin();
const deskId = 'desk-p1-n-0';
const title = 'Góc làm việc QA';

test(
  'an employee filters the desk gallery, opens a 3D preview, and sees their weekly vote after reload',
  { timeout: 120_000 },
  async (t) => {
    const launch = await loadBrowserLauncher();
    const { admin, employee } = await createOfficeAccountFixtures(origin);
    const headers = { Origin: origin, 'Content-Type': 'application/json' };
    const owner = await fetch(origin + api.login, {
      method: 'POST',
      headers,
      body: JSON.stringify({ username: admin.username, password: admin.password }),
    });
    assert.equal(owner.status, 200);
    const cookie = owner.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const publish = async <Type extends 'CLAIM_DESK' | 'SET_DESK_SHOWCASE'>(
      type: Type,
      payload: OfficeCommandPayloads[Type],
    ) => {
      const response = await fetch(origin + api.submitCommand, {
        method: 'POST',
        headers: { ...headers, Cookie: cookie },
        body: JSON.stringify({ command: { type, payload, idempotencyKey: `qa-showcase:${type}` } }),
      });
      assert.equal(response.status, 200);
      const { result } = await response.json();
      assert.equal(result.ok, true, result.errorVi);
    };
    await publish('CLAIM_DESK', { deskId, playerName: admin.displayName });
    await publish('SET_DESK_SHOWCASE', { visible: true, title, theme: 'cozy' });

    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(employee.username);
    await page.locator('#employee-password').fill(employee.password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    const openGallery = async () => {
      await page.getByTestId('dock-office-menu-btn').click();
      await page.getByTestId('hud-open-showcase-btn').click();
    };
    await openGallery();
    const gallery = page.getByTestId('desk-showcase-modal');
    const desk = gallery.getByRole('heading', { name: title });
    await desk.waitFor();
    await gallery.getByRole('button', { name: 'Tối giản' }).click();
    assert.equal(await desk.count(), 0);
    await gallery.getByRole('button', { name: 'Ấm cúng' }).click();
    await desk.waitFor();
    await gallery.getByRole('button', { name: 'Xem 3D' }).click();
    await gallery.getByRole('heading', { name: 'Thăm bàn làm việc' }).waitFor();
    await gallery.locator('canvas').waitFor();
    const vote = gallery.getByTestId(`vote-desk-${deskId}`);
    await vote.click();
    await vote.filter({ hasText: 'Đã bình chọn' }).waitFor();
    assert.equal(await vote.isDisabled(), true);
    await gallery.getByText('1 lượt tuần này · 1 tổng lượt').waitFor();
    const response = await page.request.get(origin + api.snapshot);
    assert.equal(response.status(), 200);
    const { profile, world }: OfficeSnapshot = await response.json();
    assert.deepEqual(profile.deskShowcaseVotes?.deskIds, [deskId]);
    assert.equal(world.deskLayouts[deskId].showcaseScore?.total, 1);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await openGallery();
    await vote.filter({ hasText: 'Đã bình chọn' }).waitFor();
    assert.equal(await vote.isDisabled(), true);
    await gallery.getByText('1 lượt tuần này · 1 tổng lượt').waitFor();
  },
);
