import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../../../shared/http/officeEndpoints';
import type { PlayerProfileState } from '../../../src/kernel/ports/officeSave';
import { craftingRecipe } from '../../../src/modules/inventory/domain/craftingRecipes';
import { loadBrowserLauncher, readBrowserOrigin } from './browserHarness';
import { createOfficeAccountFixtures } from './officeAccountFixtures';

const origin = readBrowserOrigin();

test(
  'an employee can craft Góc cà phê and recover the resulting inventory after reload',
  { timeout: 90_000 },
  async (t) => {
    const launch = await loadBrowserLauncher();
    const { employee } = await createOfficeAccountFixtures(origin);
    const recipe = craftingRecipe('coffee-desk-set');
    assert.ok(recipe);
    const browser = await launch();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(25_000);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Nhân viên (Employee)' }).click();
    await page.locator('#employee-username').fill(employee.username);
    await page.locator('#employee-password').fill(employee.password);
    await page.getByRole('button', { name: 'Đăng nhập Nhân viên' }).click();
    const presence = page.getByTestId('human-presence-count');
    await presence.waitFor();
    const snapshot = async (): Promise<PlayerProfileState> => {
      const result = await page.request.get(origin + api.snapshot);
      assert.equal(result.status(), 200);
      return (await result.json()).profile;
    };
    const quantity = (profile: PlayerProfileState, itemId: string) =>
      profile.inventory.find((item) => item.itemId === itemId)?.quantity ?? 0;
    const openRecipe = async () => {
      await page.getByTestId('dock-office-menu-btn').click();
      await page.getByTestId('hud-open-shop-btn').click();
      await page.getByTestId('shop-secondary-tools-trigger').click();
      await page.getByTestId('shop-tool-crafting').click();
      return page.locator('section').filter({ has: page.getByRole('heading', { name: recipe.nameVi, exact: true }) });
    };

    const insufficient = (await openRecipe()).getByRole('button', { name: 'Thiếu nguyên liệu' });
    await insufficient.waitFor();
    assert.equal(await insufficient.isDisabled(), true);
    const start = await snapshot();
    const ingredients = recipe.inputs
      .map(({ itemId, quantity: needed }) => ({ itemId, quantity: needed - quantity(start, itemId) }))
      .filter((line) => line.quantity > 0);
    const seeded = await page.request.post(origin + api.submitCommand, {
      headers: { Origin: origin },
      data: {
        expectedActorId: start.playerId,
        command: {
          type: 'PURCHASE_CART',
          idempotencyKey: 'browser-crafting-ingredients',
          payload: { lines: ingredients },
        },
      },
    });
    assert.equal(seeded.status(), 200, 'buy the missing ingredients through the normal Worker checkout');
    assert.equal((await seeded.json()).result.ok, true);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await presence.waitFor();
    const before = await snapshot();
    const card = await openRecipe();
    await card.getByRole('button', { name: 'Xem trước chế tạo' }).click();
    await card.getByRole('button', { name: 'Xác nhận chế tạo' }).click();
    await card.getByRole('button', { name: 'Đã sở hữu sản phẩm' }).waitFor();
    const after = await snapshot();
    for (const input of recipe.inputs) {
      assert.equal(quantity(after, input.itemId), quantity(before, input.itemId) - input.quantity);
    }
    assert.equal(quantity(after, recipe.outputId), 1);
    assert.equal(after.walletBalance, before.walletBalance - recipe.coinCost);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await presence.waitFor();
    const owned = (await openRecipe()).getByRole('button', { name: 'Đã sở hữu sản phẩm' });
    await owned.waitFor();
    assert.equal(await owned.isDisabled(), true);
    const restored = await snapshot();
    assert.equal(quantity(restored, recipe.outputId), quantity(after, recipe.outputId));
    for (const input of recipe.inputs) assert.equal(quantity(restored, input.itemId), quantity(after, input.itemId));
    assert.equal(restored.walletBalance, after.walletBalance);
  },
);
