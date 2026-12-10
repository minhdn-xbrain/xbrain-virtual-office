import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS } from '../../../shared/http/officeEndpoints';
import { createDefaultPlayerProfile } from '../../../shared/world/persistenceDefaults';
import { PROFILE_STORAGE_PREFIX } from '../../../src/infrastructure/persistence/storageSchema';
import { getLocalDateKey } from '../../../src/kernel/types/dateKeys';
import { getDailyHiddenObjects } from '../../../src/modules/activities/quests/domain/dailyQuests';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';

const origin = readBrowserOrigin();
const cloudflare = process.env.XBRAIN_BROWSER_RUNTIME === 'cloudflare';

test(
  'QA-002 hidden-object radar follows the office calendar while Missions stays open',
  { timeout: 90_000, skip: cloudflare },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    // Run the local demo with VITE_OFFICE_BUSINESS_TIME_ZONE=UTC.
    const start = Date.parse('2026-12-07T23:58:00Z');
    const before = getDailyHiddenObjects('2026-12-07');
    const after = getDailyHiddenObjects('2026-12-08');
    const profile = createDefaultPlayerProfile('employee-minh', start, 'UTC');
    profile.collectedHiddenIds = [before[0].id];

    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, timezoneId: 'America/Los_Angeles' });
    await page.addInitScript(
      ({ key, value }: { key: string; value: string }) => {
        localStorage.setItem(key, value);
        localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
      },
      { key: PROFILE_STORAGE_PREFIX + profile.playerId, value: JSON.stringify(profile) },
    );
    await page.clock.install({ time: start });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill('minh');
    await page.locator('#employee-password').fill('minh123');
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-living-btn').click();
    const missions = page.getByTestId('living-office-modal');
    const radar = missions.getByTestId('daily-quests-panel');
    await radar.waitFor();
    await radar.getByRole('heading', { name: '5 Nhiệm vụ ngày hôm nay (2026-12-07)' }).waitFor();

    await t.test('UTC office date and collected count before midnight', async () => {
      assert.equal(await radar.getByRole('heading', { name: 'Vật phẩm ẩn trong ngày (1/5)' }).count(), 1);
      for (const object of before) assert.equal(await radar.getByText(object.nameVi, { exact: true }).count(), 1);
    });

    await t.test('next day and reset count without reopening Missions', async () => {
      await page.clock.fastForward(180_000);
      await page.waitForFunction(() =>
        document.querySelector('[data-testid="daily-quests-panel"]')?.textContent?.includes('2026-12-08'),
      );
      assert.equal(await radar.getByRole('heading', { name: 'Vật phẩm ẩn trong ngày (0/5)' }).count(), 1);
      for (const object of after) assert.equal(await radar.getByText(object.nameVi, { exact: true }).count(), 1);
      const oldObject = before.find((object) => !after.some((next) => next.nameVi === object.nameVi));
      assert.ok(oldObject);
      assert.equal(await radar.getByText(oldObject.nameVi, { exact: true }).count(), 0);

      await page.clock.fastForward(86_400_000);
      await radar.getByRole('heading', { name: '5 Nhiệm vụ ngày hôm nay (2026-12-09)' }).waitFor();
      for (const object of getDailyHiddenObjects('2026-12-09')) {
        assert.equal(await radar.getByText(object.nameVi, { exact: true }).count(), 1, object.nameVi);
      }
    });
  },
);

test(
  'QA-002 Cloudflare radar follows the Worker snapshot with a skewed browser clock',
  { timeout: 90_000, skip: !cloudflare },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const username = process.env.XBRAIN_BROWSER_USERNAME;
    const password = process.env.XBRAIN_BROWSER_PASSWORD;
    assert.ok(username && password, 'supply a disposable local Worker employee fixture');
    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
    await page.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
    });
    await page.clock.setFixedTime(Date.now() + 2 * 86_400_000);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(username);
    await page.locator('#employee-password').fill(password);
    const [response] = await Promise.all([
      page.waitForResponse(
        (res: { url(): string; ok(): boolean }) =>
          res.url() === origin + CLOUDFLARE_REST_ENDPOINTS.snapshot && res.ok(),
      ),
      page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click(),
    ]);
    const { serverTimestamp, timeZone, profile } = await response.json();
    const officeDate = getLocalDateKey(serverTimestamp, timeZone);
    assert.notEqual(officeDate, getLocalDateKey(await page.evaluate(() => Date.now())));
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-living-btn').click();
    const radar = page.getByTestId('daily-quests-panel');
    await radar.waitFor();
    const collected = profile.collectedHiddenIdsDateKey === officeDate ? profile.collectedHiddenIds.length : 0;
    assert.equal(await radar.getByRole('heading', { name: `Vật phẩm ẩn trong ngày (${collected}/5)` }).count(), 1);
    for (const object of getDailyHiddenObjects(officeDate)) {
      assert.equal(await radar.getByText(object.nameVi, { exact: true }).count(), 1, object.nameVi);
    }
  },
);
