import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS } from '../../../shared/http/officeEndpoints';
import { createDefaultPlayerProfile } from '../../../shared/world/persistenceDefaults';
import { PROFILE_STORAGE_PREFIX } from '../../../src/infrastructure/persistence/storageSchema';
import { getLocalDateKey } from '../../../src/kernel/types/dateKeys';
import { getDailyHiddenObjects } from '../../../src/modules/activities/quests/domain/dailyQuests';
import { assertLocalBrowserOrigin, loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { pressIsometricWorldPoint } from './officeScenePointer';

const origin = readBrowserOrigin();
const cloudflare = process.env.XBRAIN_BROWSER_RUNTIME === 'cloudflare';

test(
  'collecting the A01 hidden object updates the radar and credits the employee',
  { timeout: 90_000, skip: cloudflare },
  async (t) => {
    assertLocalBrowserOrigin(origin);
    const date = '2026-12-11';
    const now = Date.parse(`${date}T10:00:00Z`);
    const object = getDailyHiddenObjects(date).find(({ zoneId }) => zoneId === 'A01');
    assert.ok(object);
    const profile = createDefaultPlayerProfile('employee-minh', now);
    const key = PROFILE_STORAGE_PREFIX + profile.playerId;
    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: 'reduce' });
    await page.addInitScript(
      ({ key, profile }: { key: string; profile: string }) => {
        localStorage.setItem(key, profile);
        localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
      },
      { key, profile: JSON.stringify(profile) },
    );
    await page.clock.setFixedTime(now);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill('minh');
    await page.locator('#employee-password').fill('minh123');
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.waitForFunction(() => Boolean(document.body.dataset.playerPos && document.body.dataset.cameraYaw));
    const wallet = page.getByTestId('hud-coin-pill');
    await wallet.filter({ hasText: `${profile.walletBalance} OC` }).waitFor();
    await pressIsometricWorldPoint(page, { x: object.x + 0.55, y: 0, z: object.z }, false);
    await page.waitForFunction(
      ({ x, z }: { x: number; z: number }) => {
        const [px, pz] = (document.body.dataset.playerPos ?? '').split(',').map(Number);
        return Math.hypot(px - x, pz - z) < 1.15;
      },
      { x: object.x, z: object.z },
    );
    const nearby = page.getByTestId('contextual-interact-hint').filter({ hasText: `Nhặt ${object.nameVi}` });
    await nearby.waitFor();
    await page.waitForFunction((id: string) => window.__VOXEL_QA_STATS__?.().hiddenObjects.includes(id), object.id);
    await page.evaluate(() => {
      new MutationObserver(() => {
        const message = document.querySelector('[data-testid="toast-container"]')?.textContent;
        if (message) document.body.dataset.qaPickupToast = message;
      }).observe(document.body, { subtree: true, childList: true });
    });
    await nearby.click();
    await wallet
      .filter({ hasText: `${profile.walletBalance + object.rewardOc} OC` })
      .waitFor({ timeout: 10_000 })
      .catch(async (error: unknown) => {
        const [balance, messages] = await Promise.all([
          wallet.innerText(),
          page.evaluate(() => ({
            message: document.body.dataset.qaPickupToast,
            position: document.body.dataset.playerPos,
          })),
        ]);
        throw new Error(`Wallet ${balance}; pickup state ${JSON.stringify(messages)}`, { cause: error });
      });
    await nearby.waitFor({ state: 'hidden' });
    await page.waitForFunction((id: string) => {
      const hidden = window.__VOXEL_QA_STATS__?.().hiddenObjects;
      return hidden && !hidden.includes(id);
    }, object.id);
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-living-btn').click();
    const radar = page.getByTestId('daily-quests-panel');
    await radar.getByRole('heading', { name: 'Vật phẩm ẩn trong ngày (1/5)' }).waitFor();
    await radar.locator('[aria-label="Đã thu thập"]').waitFor();
  },
);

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
