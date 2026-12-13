import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import type { PlayerProfileState } from '../../../src/kernel/ports/officeSave';
import { INITIAL_WALLET_COINS } from '../../../src/modules/economy/domain/wallet';
import { loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';

const origin = readBrowserOrigin();
const coffeeId = 'gift-iced-milk-coffee';

type CommandRoute = {
  request(): { postDataJSON(): { command: { type: string; idempotencyKey: string; payload: unknown } } };
  fetch(): Promise<{ status(): number }>;
  abort(): Promise<void>;
  continue(): Promise<void>;
};

test(
  'employee cart recovery survives modal closure and reload with one matching ledger entry',
  { timeout: 150_000 },
  async (t) => {
    const launchChromium = await loadBrowserLauncher();
    const { employee } = await createOfficeAccountFixtures(origin);
    const browser = await launchChromium();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(25_000);
    await page.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(employee.username);
    await page.locator('#employee-password').fill(employee.password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.getByTestId('human-presence-count').waitFor({ state: 'visible' });
    const session = await page.request.get(origin + api.session);
    assert.equal(session.status(), 200);
    const { user } = await session.json();
    assert.deepEqual(user.roles, ['employee']);

    const snap = async () => {
      const response = await page.request.get(origin + api.snapshot);
      assert.equal(response.status(), 200);
      const { profile }: { profile: PlayerProfileState } = await response.json();
      assert.equal(profile.playerId, user.id);
      return {
        balance: profile.walletBalance,
        orders: profile.recentShopOrders ?? [],
        quantity: profile.inventory.find((item) => item.itemId === coffeeId)?.quantity ?? 0,
        ledger: profile.transactions.filter((entry) => entry.source === 'shop_purchase'),
      };
    };
    const before = await snap();
    assert.equal(before.balance, INITIAL_WALLET_COINS);
    assert.deepEqual([before.orders, before.ledger], [[], []]);
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-shop-btn').click();
    await page.getByTestId('shop-tab-shop').click();
    const initialBuy = page.getByTestId('shop-preview-pane').locator('[data-testid^="buy-item-"]');
    await initialBuy.waitFor();
    assert.equal(
      await initialBuy.evaluate((button: HTMLElement) => {
        const rect = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2));
      }),
      true,
      'the purchase action is fully in view without scrolling the detail pane',
    );

    const coffeeCard = page.getByTestId('shop-item-gift-iced-milk-coffee');
    await coffeeCard.click();
    const coffee = page.getByTestId('shop-preview-pane');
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

    const once = await snap();
    assert.equal(once.balance, before.balance - 35);
    assert.equal(once.quantity, before.quantity + 1);
    assert.equal(once.orders.length, 1);
    const [order] = once.orders;
    assert.equal(order.id, `command:${keys[0]}`);
    assert.equal(order.total, 35);
    assert.deepEqual(
      order.lines.map(({ itemId, quantity, unitPrice }) => ({ itemId, quantity, unitPrice })),
      [{ itemId: coffeeId, quantity: 1, unitPrice: 35 }],
    );
    assert.equal(once.ledger.length, 1);
    const [debit] = once.ledger;
    assert.equal(debit.idempotencyKey, order.id);
    assert.equal(debit.type, 'spend');
    assert.equal(debit.amount, order.total);
    await page.getByTestId('close-shop-modal-btn').click();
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
    await coffeeCard.click();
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

    for (const viewport of [
      { width: 768, height: 1024 },
      { width: 640, height: 400 },
    ]) {
      await page.setViewportSize(viewport);
      const filterGroup = page.getByRole('group', { name: 'Danh mục cửa hàng' });
      assert.equal(
        await filterGroup.evaluate((group: HTMLElement) => group.scrollWidth <= group.clientWidth + 1),
        true,
      );
      await coffeeCard.click();
      const purchaseButton = coffee.getByTestId(`buy-item-${coffeeId}`);
      await purchaseButton.focus();
      assert.equal(
        await purchaseButton.evaluate((button: HTMLElement) => {
          const rect = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
        }),
        true,
        `wrapped filters and keyboard-reachable checkout at ${viewport.width}×${viewport.height}`,
      );
      await page.getByTestId('shop-back-to-browse').click();
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.getByTestId('close-shop-modal-btn').click();
    const wallet = page.getByTestId('hud-coin-pill');
    assert.match(await wallet.innerText(), /465 OC/);
    await wallet.click();
    const history = page.getByTestId('transaction-history-list');
    const charge = history.getByText('-35 OC', { exact: true });
    await charge.first().waitFor();
    assert.equal(await charge.count(), 1);
    const invoices = page.getByRole('region', { name: 'Hóa đơn cửa hàng' });
    const invoice = invoices.locator('summary').filter({ hasText: '35 OC' });
    assert.equal(await invoice.count(), 1);
    await history.getByRole('button', { name: 'Xem hóa đơn' }).click();
    await invoices.getByText(/1 × .+ · 35 OC\/món/).waitFor();
    assert.equal(await invoice.evaluate((summary: HTMLElement) => summary === document.activeElement), true);
    await page.keyboard.press('Escape');
    assert.equal(await wallet.evaluate((button: HTMLElement) => button === document.activeElement), true);

    console.log(
      JSON.stringify({
        kind: 'employee-recovery-verified',
        balance: after.balance,
        quantity: after.quantity,
        debits: after.ledger.length,
      }),
    );
  },
);
