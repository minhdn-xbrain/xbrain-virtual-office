import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import { loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';

const origin = readBrowserOrigin();

type ScoreRouteResponse = {
  json(): Promise<{ result: { coinsDelta: number; deduplicated?: boolean } }>;
};

type ScoreRoute = {
  request(): { postDataJSON(): { command?: { type: string; idempotencyKey: string } } };
  fetch(): Promise<ScoreRouteResponse>;
  continue(): Promise<void>;
  abort(): Promise<void>;
  fulfill(options: { response: ScoreRouteResponse }): Promise<void>;
};

test(
  'QA feature controls support keyboard focus, accessible progress, and score receipt recovery',
  { timeout: 180_000 },
  async (t) => {
    const { admin, employee } = await createOfficeAccountFixtures(origin);
    const launch = await loadBrowserLauncher();
    const browser = await launch();
    t.after(() => browser.close());

    const signIn = async (account: typeof employee, preview = false) => {
      const page = await browser.newPage({ viewport: { width: 1040, height: 720 }, reducedMotion: 'reduce' });
      await page.addInitScript(() => {
        localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
      });
      await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route: { abort(): Promise<void> }) =>
        route.abort(),
      );
      if (preview) {
        await page.route(
          `**${api.snapshot}`,
          async (route: {
            fetch(): Promise<{ json(): Promise<{ profile?: Record<string, unknown> }> }>;
            fulfill(options: { response: unknown; json?: unknown }): Promise<void>;
          }) => {
            const snapshot = await route.fetch();
            const data = await snapshot.json();
            if (data.profile) data.profile.campaignAutomaticDelivery = false;
            await route.fulfill({ response: snapshot, json: data });
          },
        );
      }
      const login = await page.request.post(origin + api.login, { headers: { Origin: origin }, data: account });
      assert.equal(login.status(), 200);
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.getByTestId('human-presence-count').waitFor();
      return page;
    };

    await t.test('campaign review moves focus in both directions and describes the hosted schedule', async () => {
      const page = await signIn(admin);
      try {
        await page.getByTestId('hud-open-admin-console-btn').click();
        await page.getByRole('button', { name: 'Chiến dịch quà', exact: true }).click();
        const campaign = page.getByRole('region', { name: 'Chiến dịch quà' });
        await campaign.getByLabel('Mã chiến dịch').fill('qa-review');
        await campaign.getByLabel('Danh sách tên đăng nhập').fill(employee.username);
        await campaign.getByRole('combobox', { name: 'Quà', exact: true }).selectOption('gift-iced-milk-coffee');
        await campaign.getByRole('spinbutton', { name: /0 = phát ngay/ }).fill('1');
        const review = campaign.getByRole('button', { name: 'Xem lại trước khi phát' });
        await review.press('Enter');
        const confirm = campaign.getByRole('button', { name: 'Xác nhận đặt lịch' });
        assert.equal(await confirm.evaluate((el: HTMLElement) => document.activeElement === el), true);
        await campaign.getByText(/đủ điều kiện phát từ/).waitFor();
        await page.keyboard.press('Tab');
        const back = campaign.getByRole('button', { name: 'Quay lại' });
        assert.equal(await back.evaluate((el: HTMLElement) => document.activeElement === el), true);
        await page.keyboard.press('Enter');
        assert.equal(await review.evaluate((el: HTMLElement) => document.activeElement === el), true);
        await campaign.getByText(/kiểm tra lịch mỗi 15 phút/).waitFor();
        await review.press('Enter');
        await confirm.press('Enter');
        const schedule = campaign.getByRole('listitem').filter({ hasText: 'qa-review' });
        await schedule.getByText(/Phát từ/).waitFor();
        await schedule.getByRole('button', { name: 'Hủy lịch này' }).press('Enter');
        await schedule.getByText(/Đã hủy/).waitFor();
        await schedule.getByText(/Xử lý lúc/).waitFor();
      } finally {
        await page.close();
      }
    });

    await t.test('the Preview panel explains that scheduled gifts will not be sent automatically', async () => {
      const page = await signIn(admin, true);
      try {
        await page.getByTestId('hud-open-admin-console-btn').click();
        await page.getByRole('button', { name: 'Chiến dịch quà', exact: true }).click();
        const campaign = page.getByRole('region', { name: 'Chiến dịch quà' });
        await campaign.getByText('Tính năng tự động phát quà theo lịch đang tắt.').waitFor();
        assert.equal(await campaign.getByText(/kiểm tra lịch mỗi 15 phút/).count(), 0);
        assert.equal(await campaign.getByRole('spinbutton', { name: /0 = phát ngay/ }).isEnabled(), true);
      } finally {
        await page.close();
      }
    });

    const page = await signIn(employee);
    t.after(() => page.close());
    const open = async (tool: string) => {
      await page.getByTestId('dock-office-menu-btn').click();
      await page.getByTestId(`hud-open-${tool}-btn`).click();
    };
    const snapshot = async () => {
      const res = await page.request.get(origin + api.snapshot);
      assert.equal(res.status(), 200);
      return res.json();
    };

    await t.test('Missions exposes the shared count as an accessible progress bar', async () => {
      await open('living');
      await page.getByTestId('living-tab-community').click();
      const progress = page.getByRole('progressbar', { name: 'Tiến độ mục tiêu cộng đồng' });
      assert.equal(await progress.getAttribute('aria-valuenow', { timeout: 3000 }), '0');
      assert.equal(await progress.getAttribute('aria-valuemax'), '50');
      assert.equal(await page.getByTestId('claim-community-goal-btn').isDisabled(), true);
      await page.keyboard.press('Escape');
    });

    await t.test('collection cards explain progress before the item list', async () => {
      await open('shop');
      await page.getByTestId('shop-secondary-tools-trigger').click();
      await page.getByTestId('shop-tool-collections').click();
      const garden = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Vườn trên bàn' }) });
      const claim = garden.getByRole('button', { name: 'Còn thiếu 2 món' });
      assert.equal(await claim.isDisabled(), true);
      assert.equal(
        await claim.evaluate((el: HTMLElement) => el.nextElementSibling?.tagName),
        'UL',
        'the reward state is shown before the inventory detail',
      );
      await page.keyboard.press('Escape');
    });

    await t.test('Game Center tabs navigate by arrow without activating a game', async () => {
      await open('gamecenter');
      const gomoku = page.getByTestId('gamecenter-tab-gomoku');
      const snake = page.getByTestId('gamecenter-tab-snake');
      await gomoku.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await snake.evaluate((el: HTMLElement) => document.activeElement === el), true);
      assert.equal(await gomoku.getAttribute('aria-selected'), 'true');
      await page.keyboard.press('Enter');
      assert.equal(await snake.getAttribute('aria-selected'), 'true');
      const game = page.getByRole('tabpanel', { name: 'Snake', exact: true });
      assert.equal(await snake.getAttribute('aria-controls'), await game.getAttribute('id'));
      await page.keyboard.press('Escape');
    });

    await t.test('a lost score response still produces a receipt banner and a single reward', async () => {
      const initial = (await snapshot()).profile.walletBalance;
      const commands: { key: string; coinsDelta: number; deduplicated?: boolean }[] = [];
      await page.route(`**${api.submitCommand}`, async (route: ScoreRoute) => {
        const { command } = route.request().postDataJSON();
        if (command?.type !== 'SUBMIT_GAME_SCORE') return route.continue();
        const res = await route.fetch();
        const { result } = await res.json();
        commands.push({
          key: command.idempotencyKey,
          coinsDelta: result.coinsDelta,
          deduplicated: result.deduplicated,
        });
        if (commands.length === 1) return route.abort();
        await route.fulfill({ response: res });
      });
      await open('gamecenter');
      await page.getByTestId('gamecenter-tab-tetris').click();
      const start = page.getByTestId('tetris-start-btn');
      const drop = page.getByRole('button', { name: 'Thả nhanh' });
      await start.click();
      for (let i = 0; i < 20 && (await start.textContent()) !== 'Chơi lại'; i++) {
        await drop.click({ timeout: 3000 }).catch(async (error: unknown) => {
          if ((await start.textContent()) !== 'Chơi lại') throw error;
        });
        // The authoritative game rate-limits inputs. Leave room for each hard drop to settle.
        await page.waitForTimeout(280);
      }
      assert.equal(await start.textContent(), 'Chơi lại');
      const banner = page.getByTestId('game-reward-banner');
      await banner.getByText(/Đã lưu kết quả và cộng \d+ OC/).waitFor({ timeout: 10_000 });
      assert.equal(commands.length, 2);
      assert.equal(commands[1].key, commands[0].key);
      assert.equal(commands[1].deduplicated, true);
      assert.ok(commands[0].coinsDelta > 0);
      const saved = (await snapshot()).profile;
      assert.equal(saved.walletBalance, initial + commands[0].coinsDelta);
      assert.equal(saved.transactions.filter(({ source }: { source: string }) => source === 'tetris').length, 1);
    });
  },
);
