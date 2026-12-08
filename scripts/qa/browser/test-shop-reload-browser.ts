import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_WALLET_COINS } from '../../../src/modules/economy/domain/wallet';

const origin = new URL(process.env.XBRAIN_BROWSER_ORIGIN ?? 'http://127.0.0.1:4391').origin;
const admin = {
  username: 'browser-shop-admin',
  displayName: 'Browser Shop Admin',
  password: 'browser-shop-password-2026',
  avatarPresetId: 'minh',
  clothingColorId: 'sky',
};

type CommandRoute = {
  request(): { postDataJSON(): { command: { type: string; idempotencyKey: string; payload: unknown } } };
  fetch(): Promise<{ status(): number }>;
  abort(): Promise<void>;
  continue(): Promise<void>;
};

test(
  'an uncertain cart receipt survives modal closure and full browser reload without a second debit',
  { timeout: 90_000 },
  async (t) => {
    assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
    const modulePath = process.env.XBRAIN_PLAYWRIGHT_MODULE ?? 'playwright';
    const { chromium } = await import(modulePath);
    const seed = await fetch(origin + '/api/auth/bootstrap-admin', {
      method: 'POST',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.FIRST_ADMIN_SECRET ?? 'xbrain-local-browser-test-secret'}`,
      },
      body: JSON.stringify(admin),
    });
    assert.equal(seed.status, 201, 'use fresh disposable local D1 for this browser test');
    const browser = await chromium.launch({
      executablePath: process.env.XBRAIN_CHROME,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(25_000);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(admin.username);
    await page.locator('#employee-password').fill(admin.password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-shop-btn').click();
    await page.getByTestId('shop-tab-shop').click();

    const coffee = page.getByTestId('shop-item-gift-iced-milk-coffee');
    await coffee.getByRole('button', { name: /Thêm .+ vào giỏ/i }).click();
    await coffee.getByTestId('buy-item-gift-iced-milk-coffee').click();
    const confirmIndividual = coffee.getByRole('button', { name: 'Xác nhận mua', exact: true });
    assert.equal(await confirmIndividual.isEnabled(), true);

    const keys: string[] = [];
    const quotes: unknown[] = [];
    const lostResponseStatuses: number[] = [];
    await page.route('**/api/commands', async (route: CommandRoute) => {
      const { command } = route.request().postDataJSON();
      if (command.type !== 'PURCHASE_CART') return route.continue();
      keys.push(command.idempotencyKey);
      quotes.push(command.payload);
      if (keys.length > 2) return route.continue();
      // Real Worker processes the purchase and automatic retry; the browser loses both responses.
      const response = await route.fetch();
      lostResponseStatuses.push(response.status());
      await route.abort();
    });

    const cart = page.getByRole('region', { name: 'Giỏ hàng' });
    await cart.getByRole('button', { name: /Xem thanh toán/i }).click();
    await cart.getByRole('button', { name: /Xác nhận trả 35 OC/i }).click();
    const recoverCart = cart.getByRole('button', { name: 'Kiểm tra lại giao dịch' });
    await cart
      .getByRole('button', { name: 'Kiểm tra lại giao dịch' })
      .and(page.locator(':enabled'))
      .waitFor({ state: 'visible' });
    assert.deepEqual(lostResponseStatuses, [200, 200], 'purchase and retry both reached the real Worker');
    assert.ok(keys[0]);
    assert.equal(keys[1], keys[0]);
    assert.equal(
      (await confirmIndividual.count()) > 0 && (await confirmIndividual.isEnabled()),
      false,
      'individual purchase must not be actionable while cart receipt recovery is pending',
    );

    const snap = async () => {
      const response = await page.request.get(origin + '/api/office/snapshot');
      assert.equal(response.status(), 200);
      const { profile } = await response.json();
      return {
        balance: profile.walletBalance,
        orders: profile.recentShopOrders.filter((o: { total: number }) => o.total === 35).length,
        quantity:
          profile.inventory.find((x: { itemId: string }) => x.itemId === 'gift-iced-milk-coffee')?.quantity ?? 0,
      };
    };
    const once = await snap();
    assert.equal(once.balance, INITIAL_WALLET_COINS - 35);
    assert.equal(once.orders, 1);
    await page.getByRole('button', { name: 'Đóng', exact: true }).click();
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-shop-btn').click();
    await page.getByTestId('shop-tab-shop').click();
    const pendingAfterModalReopen = await recoverCart.isVisible();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-shop-btn').click();
    await page.getByTestId('shop-tab-shop').click();
    await recoverCart.waitFor({ state: 'visible' });
    assert.equal(pendingAfterModalReopen, true, 'uncertain receipt must survive modal close and reopen');
    assert.equal(keys.length, 2, 'reopening and reloading do not auto-submit an uncertain purchase');
    assert.deepEqual(await snap(), once, 'only the original debit and grant exist before recovery');
    assert.equal(await coffee.getByRole('button', { name: /Thêm .+ vào giỏ/i }).isEnabled(), false);
    assert.equal(await coffee.getByTestId('buy-item-gift-iced-milk-coffee').isEnabled(), false);
    await recoverCart.click();
    await cart.waitFor({ state: 'hidden' });
    const after = await snap();
    assert.equal(keys.length, 3);
    assert.equal(keys[2], keys[0], 'recovery must preserve exactly the original command key');
    assert.deepEqual(quotes[2], quotes[0], 'recovery must preserve exactly the original reviewed quote');
    assert.deepEqual(after, once, 'recovery must not debit or grant a second gift');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-shop-btn').click();
    await page.getByTestId('shop-tab-shop').click();
    assert.equal(await recoverCart.count(), 0, 'settled receipt does not reappear after refresh');
    assert.equal(keys.length, 3, 'settled receipt is never sent again');
    assert.deepEqual(await snap(), once);
    console.log(JSON.stringify({ kind: 'recovery-verified', browserRequests: keys.length, duplicateDebits: 0, after }));
  },
);
