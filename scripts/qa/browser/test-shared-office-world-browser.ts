import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api, roomWebSocketPath } from '../../../shared/http/officeEndpoints';
import { createWorldReader, type WorldState } from '../../../shared/multiplayer/schema/WorldState';
import type { PlayerProfileState } from '../../../src/kernel/ports/officeSave';
import { getDailyHiddenObjects } from '../../../src/modules/activities/quests/domain/dailyQuests';
import { OFFICE_MAP_DATA } from '../../../src/world/map/officeMapData';
import { loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';
import { hoverIsometricWorldPoint, pressIsometricWorldPoint } from './officeScenePointer';

const origin = readBrowserOrigin();
const cactus = 'decor-cactus-mini';

test('office furniture replicates and daily pickups stay scoped to the collector', { timeout: 160_000 }, async (t) => {
  const { admin, employee } = await createOfficeAccountFixtures(origin);
  const launch = await loadBrowserLauncher();
  const browser = await launch();
  t.after(() => browser.close());

  async function enter(account: typeof employee) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
    });
    const read = createWorldReader();
    let state: WorldState | undefined;
    page.on(
      'websocket',
      (socket: {
        url(): string;
        on(event: 'framereceived', callback: (frame: { payload: string | Buffer }) => void): void;
      }) => {
        if (new URL(socket.url()).pathname !== roomWebSocketPath()) return;
        socket.on('framereceived', ({ payload }) => {
          if (Buffer.isBuffer(payload)) state = read(payload).state;
        });
      },
    );
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(account.username);
    await page.locator('#employee-password').fill(account.password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.getByTestId('player-nickname-tag').waitFor();
    return {
      page,
      objects: () => state?.objects,
      async profile(): Promise<PlayerProfileState> {
        const snapshot = await page.request.get(origin + api.snapshot);
        assert.equal(snapshot.status(), 200);
        return (await snapshot.json()).profile;
      },
    };
  }

  async function waitFor(check: () => unknown, message: string) {
    const deadline = Date.now() + 12_000;
    while (!check() && Date.now() < deadline) await delay(100);
    assert.ok(check(), message);
  }

  const builder = await enter(admin);
  const observer = await enter(employee);
  const page = builder.page;
  await page.bringToFront();
  await page.waitForFunction(() => {
    const nameplate = document.querySelector('[data-testid="player-nickname-tag"]')?.getBoundingClientRect();
    return (
      document.body.dataset.playerPos &&
      document.body.dataset.cameraYaw &&
      nameplate &&
      Math.abs(nameplate.left + nameplate.width / 2 - window.innerWidth / 2) < 4
    );
  });
  const beforeBuild = await builder.profile();
  const quantity = (profile: PlayerProfileState) =>
    profile.inventory.find(({ itemId }) => itemId === cactus)?.quantity ?? 0;
  async function placePreviewAt(x: number, z: number) {
    const status = page.getByTestId('build-validation-status').filter({
      hasText: `Hợp lệ (${x.toFixed(1)}, ${z.toFixed(1)})`,
    });
    // Each new pointer event gives the raycast a chance to run after mounting the build overlay.
    for (let attempt = 0; attempt < 8 && !(await status.isVisible()); attempt++) {
      await hoverIsometricWorldPoint(page, { x: x + (attempt % 2 ? 0.08 : -0.08), y: 0.028, z });
      await delay(120);
    }
    await status.waitFor({ timeout: 3000 });
  }

  await t.test('the builder can place, rotate, move and remove furniture', async () => {
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-toggle-build-btn').click();
    await page.getByTestId(`build-item-${cactus}`).click();
    await placePreviewAt(13.5, 7.5);
    await page.getByTestId('build-confirm-place-btn').click();
    const findCactus = () => [...(observer.objects()?.values() ?? [])].find(({ itemId }) => itemId === cactus);
    await waitFor(
      () => findCactus()?.x === 13.5 && findCactus()?.z === 7.5,
      'observer must see the placed cactus',
    ).catch(async (cause) => {
      const status = await page.getByTestId('build-validation-status').textContent();
      throw new Error(`Build status: ${status}; replicated cactus: ${JSON.stringify(findCactus())}`, { cause });
    });
    const placed = findCactus();
    assert.ok(placed);
    const objectId = placed.id;
    const rotation = placed.rotationQuarterTurns;
    assert.equal(quantity(await builder.profile()), quantity(beforeBuild) - 1);

    const observerObject = () => observer.objects()?.get(objectId);
    await page.getByTestId('build-rotate-btn').click();
    await waitFor(
      () => observerObject() != null && observerObject()?.rotationQuarterTurns !== rotation,
      'observer must see the new rotation',
    );
    await page.getByTestId('build-start-move-btn').click();
    await placePreviewAt(14, 8);
    await page.getByTestId('build-confirm-move-btn').click();
    await waitFor(() => observerObject()?.x === 14 && observerObject()?.z === 8, 'observer must see the new position');

    await page.getByTestId('build-remove-object-btn').click();
    await waitFor(() => observer.objects() && !observerObject(), 'observer must see the removal');
    assert.equal(quantity(await builder.profile()), quantity(beforeBuild));
    await page.getByTestId('build-exit-btn').click();
  });

  await t.test('both employees can independently collect the same daily item', async () => {
    const buildExit = page.getByTestId('build-exit-btn');
    if (await buildExit.isVisible()) await buildExit.click();
    const spawns = getDailyHiddenObjects((await builder.profile()).collectedHiddenIdsDateKey);
    const distanceToArrival = ({ zoneId, x, z }: (typeof spawns)[number]) => {
      const anchor = OFFICE_MAP_DATA.zoneAnchors.find((entry) => entry.zoneId === zoneId);
      assert.ok(anchor);
      return Math.hypot(anchor.x - x, anchor.z - z);
    };
    const item =
      spawns.find(({ zoneId }) => zoneId === 'A01') ??
      spawns.sort((a, b) => distanceToArrival(a) - distanceToArrival(b))[0];
    assert.ok(item);
    for (const player of [builder, observer]) {
      const view = player.page;
      await view.bringToFront();
      const zone = view.getByTestId('current-zone-label').filter({ hasText: new RegExp(`^${item.zoneId}`) });
      if (!(await zone.isVisible())) {
        await view.getByTestId('zone-nav-trigger').click();
        await view.getByTestId(`zone-nav-item-${item.zoneId}`).click();
        await zone.waitFor();
        const arrival = OFFICE_MAP_DATA.zoneAnchors.find(({ zoneId }) => zoneId === item.zoneId);
        assert.ok(arrival);
        await view.waitForFunction(({ x, z }: { x: number; z: number }) => {
          const [px, pz] = (document.body.dataset.playerPos ?? '').split(',').map(Number);
          return Math.hypot(px - x, pz - z) < 0.2;
        }, arrival);
      }
      await view.waitForFunction(() => {
        const nameplate = document.querySelector('[data-testid="player-nickname-tag"]')?.getBoundingClientRect();
        return nameplate && Math.abs(nameplate.left + nameplate.width / 2 - window.innerWidth / 2) < 4;
      });
      const hint = view.getByTestId('contextual-interact-hint').filter({ hasText: `Nhặt ${item.nameVi}` });
      const before = await player.profile();
      assert.ok(!before.collectedHiddenIds.includes(item.id));
      await view.waitForFunction((id: string) => window.__VOXEL_QA_STATS__?.().hiddenObjects.includes(id), item.id);
      if (player === observer && !(await hint.isVisible())) {
        await pressIsometricWorldPoint(view, { x: item.x + 0.55, y: 0, z: item.z }, false);
        await hint.waitFor();
      }
      const [response] = await Promise.all([
        view.waitForResponse(
          (res: { url(): string; request(): { postDataJSON(): { command?: { type?: string } } } }) =>
            res.url() === origin + api.submitCommand &&
            res.request().postDataJSON().command?.type === 'COLLECT_HIDDEN_OBJECT',
          { timeout: 15_000 },
        ),
        (async () => {
          if (await hint.isVisible()) await hint.click();
          else await pressIsometricWorldPoint(view, { x: item.x, y: 0.35, z: item.z }, false);
        })(),
      ]).catch(async (cause) => {
        const state = await view.evaluate(() => ({
          position: document.body.dataset.playerPos,
          hint: document.querySelector('[data-testid="contextual-interact-hint"]')?.textContent,
        }));
        throw new Error(`${player === builder ? 'Builder' : 'Observer'} pickup at ${JSON.stringify(state)}`, { cause });
      });
      assert.equal(response.status(), 200, JSON.stringify(await response.json()));
      await view
        .getByTestId('hud-coin-pill')
        .filter({ hasText: `${before.walletBalance + item.rewardOc} OC` })
        .waitFor();
      const after = await player.profile();
      assert.ok(after.collectedHiddenIds.includes(item.id));
      assert.equal(after.walletBalance, before.walletBalance + item.rewardOc);
      await view.waitForFunction((id: string) => {
        const objects = window.__VOXEL_QA_STATS__?.().hiddenObjects;
        return objects && !objects.includes(id);
      }, item.id);
      await hint.waitFor({ state: 'hidden' });
      if (player === builder) {
        // Clear the picker from the other client's raycast before it approaches the same item.
        const exitZone = item.zoneId === 'A01' ? 'A02' : 'A01';
        await view.getByTestId('zone-nav-trigger').click();
        await view.getByTestId(`zone-nav-item-${exitZone}`).click();
        await view
          .getByTestId('current-zone-label')
          .filter({ hasText: new RegExp(`^${exitZone}`) })
          .waitFor();
      }
    }
  });
});
