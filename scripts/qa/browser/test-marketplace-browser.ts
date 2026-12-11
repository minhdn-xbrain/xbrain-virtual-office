import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import type { PlayerProfileState } from '../../../src/kernel/ports/officeSave';
import { loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';

const origin = readBrowserOrigin();
const coffeeId = 'gift-iced-milk-coffee';

test(
  'office accounts can cancel and buy listings and settle gifts across two browser sessions',
  { timeout: 180_000 },
  async (t) => {
    const launch = await loadBrowserLauncher();
    const { employee, admin } = await createOfficeAccountFixtures(origin);
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
      // Keep the office-day poll outside this test so only the button can initiate the expected refresh.
      window.setInterval = new Proxy(window.setInterval, {
        apply(target, receiver, args) {
          if (args[1] === 5_000) args[1] = 120_000;
          return Reflect.apply(target, receiver, args);
        },
      });
    });
    const headers = { Origin: origin, 'Content-Type': 'application/json' };
    const adminLogin = await fetch(origin + api.login, {
      method: 'POST',
      headers,
      body: JSON.stringify({ username: admin.username, password: admin.password }),
    });
    assert.equal(adminLogin.status, 200);
    const cookie = adminLogin.headers.get('set-cookie')?.split(';')[0];
    assert.ok(cookie);
    const other = await fetch(origin + api.submitCommand, {
      method: 'POST',
      headers: { ...headers, Cookie: cookie },
      body: JSON.stringify({
        command: {
          type: 'LIST_MARKET_ITEM',
          idempotencyKey: 'qa-other-market-listing',
          payload: { itemId: coffeeId, quantity: 1, price: 60 },
        },
      }),
    });
    assert.equal(other.status, 200);
    assert.equal((await other.json()).result.ok, true);

    const snapshotUrl = origin + api.snapshot;
    const snapshot = async (browserPage = page): Promise<PlayerProfileState> => {
      const response = await browserPage.request.get(snapshotUrl);
      assert.equal(response.status(), 200);
      return (await response.json()).profile;
    };
    const coffee = (profile: PlayerProfileState) =>
      profile.inventory.find(({ itemId }) => itemId === coffeeId)?.quantity ?? 0;
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(employee.username);
    await page.locator('#employee-password').fill(employee.password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await page.getByTestId('human-presence-count').waitFor();
    await page.getByTestId('player-nickname-tag').waitFor();
    const before = await snapshot();
    await page.getByTestId('dock-office-menu-btn').click();
    await page.getByTestId('hud-open-shop-btn').click();
    await page.getByTestId('shop-secondary-tools-trigger').click();
    await page.getByTestId('shop-tool-market').click();

    const otherListing = page.getByText(admin.displayName).filter({ hasText: '60 OC' });
    await otherListing.waitFor();
    const form = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Đăng bán vật phẩm' }) });
    await form.getByRole('combobox').selectOption(`stack:${coffeeId}`);
    await page.getByLabel('Giá cả lô (OC)').fill('40');
    await page.getByRole('button', { name: 'Xác nhận đăng bán' }).click();
    const own = page.getByRole('button', { name: 'Đang xem tin của tôi' });
    await own.waitFor();
    await own.click();
    await otherListing.waitFor();
    await page.getByRole('button', { name: 'Xem tin của tôi', exact: true }).click();
    assert.equal(await own.getAttribute('aria-pressed'), 'true');
    assert.equal(await otherListing.count(), 0);
    const listed = await snapshot();
    const listing = listed.marketListings?.find(({ sellerId }) => sellerId === before.playerId);
    assert.ok(listing && listing.status === 'open');
    assert.equal(coffee(listed), coffee(before) - 1);
    assert.equal(listed.walletBalance, before.walletBalance);

    const [response] = await Promise.all([
      page.waitForResponse((res: { url(): string; ok(): boolean }) => res.url() === snapshotUrl && res.ok()),
      page.getByRole('button', { name: 'Làm mới', exact: true }).click(),
    ]);
    const refreshed: PlayerProfileState = (await response.json()).profile;
    assert.equal(refreshed.marketListings?.find(({ id }) => id === listing.id)?.status, 'open');
    assert.equal(await own.getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Hủy và lấy lại vật phẩm' }).click();
    await page.getByText('Đã hủy', { exact: true }).waitFor();
    const cancelled = await snapshot();
    assert.equal(cancelled.marketListings?.find(({ id }) => id === listing.id)?.status, 'cancelled');
    assert.equal(coffee(cancelled), coffee(before));
    assert.equal(cancelled.walletBalance, before.walletBalance);

    const peer = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    await peer.addInitScript(() => {
      localStorage.setItem('xbrain_office.graphics', JSON.stringify({ schemaVersion: 1, quality: 'low' }));
    });
    await peer.goto(origin, { waitUntil: 'domcontentloaded' });
    await peer.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await peer.locator('#employee-username').fill(admin.username);
    await peer.locator('#employee-password').fill(admin.password);
    await peer.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    await peer.getByTestId('human-presence-count').waitFor();
    const sellerBefore = await snapshot(peer);

    await t.test('a marketplace purchase settles the buyer and seller accounts', async () => {
      await page.getByRole('button', { name: 'Đang xem tin của tôi' }).click();
      const sellerRow = page.getByRole('listitem').filter({ has: otherListing });
      await sellerRow.getByRole('button', { name: 'Mua lô này' }).click();
      await sellerRow.getByRole('button', { name: 'Xác nhận trả 60 OC' }).click();
      await sellerRow.waitFor({ state: 'hidden' });
      const buyerAfter = await snapshot();
      const sellerAfter = await snapshot(peer);
      assert.equal(buyerAfter.walletBalance, cancelled.walletBalance - 60);
      assert.equal(coffee(buyerAfter), coffee(cancelled) + 1);
      assert.equal(sellerAfter.walletBalance, sellerBefore.walletBalance + 57);
      assert.equal(coffee(sellerAfter), coffee(sellerBefore));
      assert.equal(sellerAfter.marketListings?.find(({ price }) => price === 60)?.status, 'sold');
    });

    await t.test('a recipient can claim a gift or decline it for an exact refund', async () => {
      await page.getByTestId('shop-secondary-tools-trigger').click();
      await page.getByTestId('shop-tool-gifts').click();
      await peer.getByTestId('dock-office-menu-btn').click();
      await peer.getByTestId('hud-open-shop-btn').click();
      await peer.getByTestId('shop-secondary-tools-trigger').click();
      await peer.getByTestId('shop-tool-gifts').click();

      const senderBefore = await snapshot();
      const recipientBefore = await snapshot(peer);
      async function sendGift(message: string) {
        await page.getByLabel('Tên đăng nhập người nhận').fill(admin.username);
        await page.getByLabel('Nguồn quà').selectOption('shop');
        await page.getByLabel(/^Vật phẩm/).selectOption(`stack:${coffeeId}`);
        await page.getByLabel('Lời nhắn').fill(message);
        await page.getByRole('button', { name: 'Thêm vào gói quà' }).click();
        const [response] = await Promise.all([
          page.waitForResponse((res: { url(): string }) => res.url() === origin + api.submitCommand),
          page.getByRole('button', { name: 'Mua và gửi · 35 OC' }).click(),
        ]);
        assert.equal(response.status(), 200);
        assert.equal((await response.json()).result.ok, true);
        await peer.getByRole('button', { name: 'Làm mới', exact: true }).click();
        return peer.getByRole('listitem').filter({ hasText: message });
      }

      const claim = await sendGift('QA gift to claim');
      await claim.getByRole('button', { name: 'Nhận quà', exact: true }).click();
      await claim.getByText('Đã nhận', { exact: true }).waitFor();
      const afterClaim = await snapshot();
      assert.equal(afterClaim.walletBalance, senderBefore.walletBalance - 35);
      assert.equal(coffee(await snapshot(peer)), coffee(recipientBefore) + 1);

      const decline = await sendGift('QA gift to decline');
      assert.equal((await snapshot()).walletBalance, afterClaim.walletBalance - 35);
      await decline.getByRole('button', { name: 'Từ chối', exact: true }).click();
      await decline.getByText('Đã từ chối', { exact: true }).waitFor();
      assert.equal((await snapshot()).walletBalance, afterClaim.walletBalance);
      assert.equal(coffee(await snapshot(peer)), coffee(recipientBefore) + 1);
    });
  },
);
