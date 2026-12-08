import assert from 'node:assert/strict';
import test from 'node:test';
import { createCommerceActions } from '../modules/commerce/services/clientActions';
import type { EconomyCommandEnvelope } from '../kernel/ports/officeSave';
import type { OfficeClientPort } from '../kernel/contracts/OfficeClientPort';
import { canonicalFingerprint } from '../../shared/office/commandEvidence';
import { applyOfficeCommand } from '../../shared/office/officeCommands';
import { isPlayerProfile } from '../infrastructure/persistence/officeSaveValidation';
import { createInventoryPort } from '../modules/inventory/services/inventoryPort';
import { createDefaultOfficeWorldState, createDefaultPlayerProfile } from '../../shared/world/persistenceDefaults';
import { parseCommandIntent } from '../../worker/services/commandIntent';

const now = Date.UTC(2026, 11, 4);
const itemId = 'gift-milk-tea';
const profile = () => ({ ...createDefaultPlayerProfile('shopper', now), walletBalance: 200 });
const world = () => createDefaultOfficeWorldState(false, now);
const command = (quantity: number, id = itemId) => ({
  idempotencyKey: 'buy:batch-1',
  type: 'PURCHASE_ITEM' as const,
  playerId: 'shopper',
  clientTimestamp: now,
  payload: { itemId: id, quantity },
});

test('a shop command debits and grants a whole quantity or changes nothing', () => {
  const initial = profile();
  const bought = applyOfficeCommand(initial, world(), command(3), now);
  assert.equal(bought.ok, true);
  assert.equal(bought.profile.walletBalance, 65);
  assert.equal(bought.profile.inventory.find((item) => item.itemId === itemId)?.quantity, 3);
  assert.equal(bought.profile.stats.itemsPurchased, initial.stats.itemsPurchased + 3);
  for (const invalid of [command(5), command(0), command(1.5), command(21), command(2, 'decor-cactus-mini')]) {
    const rejected = applyOfficeCommand(profile(), world(), invalid, now);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.profile.walletBalance, 200);
    assert.deepEqual(rejected.profile.inventory, profile().inventory);
  }
});

test('cart checkout settles all items together and fingerprints order-independently', () => {
  const second = 'gift-iced-milk-coffee';
  const lines = [
    { itemId, quantity: 2 },
    { itemId: second, quantity: 2 },
  ];
  const input = {
    ...command(1),
    type: 'PURCHASE_CART' as const,
    idempotencyKey: 'cart:1',
    payload: { lines },
  };
  const initial = profile();
  const bought = applyOfficeCommand(initial, world(), input, now);
  assert.equal(bought.ok, true);
  assert.equal(bought.profile.walletBalance, 40);
  assert.equal(bought.profile.recentShopOrders?.[0]?.total, 160);
  assert.equal(bought.profile.recentShopOrders?.[0]?.lines.length, 2);
  assert.ok(isPlayerProfile(bought.profile, initial.playerId));
  for (const line of lines) {
    const initialQty = initial.inventory.find((entry) => entry.itemId === line.itemId)?.quantity ?? 0;
    assert.equal(
      bought.profile.inventory.find((entry) => entry.itemId === line.itemId)?.quantity,
      initialQty + line.quantity,
    );
  }
  for (const invalid of [
    {
      lines: [
        { itemId, quantity: 2 },
        { itemId: second, quantity: 20 },
      ],
    },
    {
      lines: [
        { itemId, quantity: 1 },
        { itemId, quantity: 2 },
      ],
    },
  ]) {
    const rejected = applyOfficeCommand(profile(), world(), { ...input, payload: invalid }, now);
    assert.equal(rejected.ok, false);
    assert.equal(rejected.profile.walletBalance, initial.walletBalance);
    assert.deepEqual(rejected.profile.inventory, initial.inventory);
  }
  assert.equal(
    canonicalFingerprint(input.type, input.payload),
    canonicalFingerprint(input.type, { lines: [...lines].reverse() }),
  );
  assert.equal(parseCommandIntent({ command: input }).type, 'PURCHASE_CART');
});

test('a stale cart quote returns a recoverable conflict and a reviewed retry is charged once', () => {
  const initial = profile();
  const input = {
    ...command(1),
    type: 'PURCHASE_CART' as const,
    payload: { lines: [{ itemId, quantity: 2, expectedUnitPrice: 44 }] },
  };
  const office = world();
  const stale = applyOfficeCommand(initial, office, input, now);
  assert.equal(stale.ok, false);
  assert.equal(stale.errorCode, 'SHOP_PRICE_CHANGED');
  assert.equal(stale.profile.walletBalance, initial.walletBalance);
  assert.deepEqual(stale.profile.inventory, initial.inventory);
  assert.deepEqual(stale.profile.recentShopOrders, initial.recentShopOrders);
  const reviewed = { ...input, payload: { lines: [{ itemId, quantity: 2, expectedUnitPrice: 45 }] } };
  const purchased = applyOfficeCommand(stale.profile, stale.world, reviewed, now);
  assert.equal(purchased.ok, true, purchased.errorVi);
  assert.equal(purchased.profile.walletBalance, 110);
  const retry = applyOfficeCommand(purchased.profile, purchased.world, reviewed, now);
  assert.equal(retry.deduplicated, true);
  assert.equal(retry.profile.walletBalance, 110);
  assert.equal(retry.profile.recentShopOrders?.length, 1);
});

test('an uncertain cart receipt is retried with the exact quote and operation key', async () => {
  let current = profile();
  let shared = world();
  let calls = 0;
  const client = {
    session: () => ({ id: current.playerId }),
    identity: { hasPermission: () => true },
    clock: { now: () => now },
    makeCommandKey: () => `fallback:${calls}`,
    notify: () => {},
    play: () => {},
    submit: async (input: EconomyCommandEnvelope<'PURCHASE_CART'>) => {
      assert.equal(input.type, 'PURCHASE_CART');
      calls++;
      const result = applyOfficeCommand(current, shared, input, now);
      current = result.profile;
      shared = result.world;
      return calls === 1 ? { ...result, ok: false, errorCode: 'NETWORK_ERROR' } : result;
    },
  } as unknown as OfficeClientPort;
  const actions = createCommerceActions(() => client);
  const quote = [{ itemId, quantity: 2, expectedUnitPrice: 45 }];
  assert.equal(await actions.purchaseCart(quote, 'cart:stable-attempt', current.playerId), 'pending');
  assert.equal(await actions.purchaseCart(quote, 'cart:stable-attempt', current.playerId), 'paid');
  assert.equal(current.walletBalance, 110);
  assert.equal(current.recentShopOrders?.length, 1);
});

test('item protection applies in the inventory port and persists until removed', () => {
  let current = { ...profile(), inventory: [{ itemId, quantity: 2, acquiredAt: now }] };
  const protect = (value: boolean) =>
    applyOfficeCommand(
      current,
      world(),
      {
        playerId: 'shopper',
        idempotencyKey: value ? 'protect:on' : 'protect:off',
        clientTimestamp: now,
        type: 'SET_ITEM_PROTECTION',
        payload: { itemId, protected: value },
      },
      now,
    );
  const inventory = createInventoryPort({
    read: () => current,
    write: (_, next) => {
      current = next;
    },
  });
  current = protect(true).profile;
  assert.equal(inventory.consumeItem('shopper', itemId, 1).ok, false);
  assert.equal(inventory.quantity('shopper', itemId), 2);
  current = protect(false).profile;
  assert.equal(inventory.consumeItem('shopper', itemId, 1).ok, true);
  assert.equal(inventory.quantity('shopper', itemId), 1);
});

test('crafting consumes all required items and grants a discoverable item atomically', () => {
  const starting = {
    ...profile(),
    inventory: [
      { itemId: 'gift-matcha-latte', quantity: 2, acquiredAt: now },
      { itemId: 'gift-mini-cake', quantity: 1, acquiredAt: now },
    ],
  };
  const input = {
    playerId: 'shopper',
    idempotencyKey: 'craft:tea',
    clientTimestamp: now,
    type: 'CRAFT_ITEM' as const,
    payload: { recipeId: 'tea-break-desk-set' },
  };
  const rejected = applyOfficeCommand(
    { ...starting, protectedCatalogItemIds: ['gift-mini-cake'] },
    world(),
    input,
    now,
  );
  assert.equal(rejected.ok, false);
  assert.deepEqual(rejected.profile.inventory, starting.inventory);
  const made = applyOfficeCommand(starting, world(), input, now);
  assert.equal(made.ok, true);
  assert.deepEqual(
    made.profile.inventory.map(({ itemId }) => itemId),
    ['decor-mug-matcha'],
  );
  assert.ok(made.profile.discoveredCatalogItemIds?.includes('decor-mug-matcha'));
  assert.equal(applyOfficeCommand(made.profile, world(), input, now).deduplicated, true);
});

test('completing a collection grants its fixed reward only once', () => {
  const command = {
    playerId: 'shopper',
    clientTimestamp: now,
    type: 'CLAIM_COLLECTION_REWARD' as const,
    idempotencyKey: 'collection:one',
    payload: { collectionId: 'desk-garden' },
  };
  assert.equal(applyOfficeCommand(profile(), world(), command, now).ok, false);
  const discovered = {
    ...profile(),
    discoveredCatalogItemIds: ['decor-cactus-mini', 'decor-bonsai-zen', 'decor-monstera-mini'],
  };
  const earned = applyOfficeCommand(discovered, world(), command, now);
  assert.equal(earned.ok, true);
  assert.equal(earned.profile.walletBalance, 265);
  assert.deepEqual(earned.profile.claimedCollectionIds, ['desk-garden']);
  assert.ok(isPlayerProfile(earned.profile, 'shopper'));
  assert.equal(
    applyOfficeCommand(earned.profile, world(), { ...command, idempotencyKey: 'collection:two' }, now).ok,
    false,
  );
});

test('wishlist uses the actor profile and accepts legacy profiles without the field', () => {
  const initial = profile();
  assert.ok(isPlayerProfile(initial, 'shopper'));
  const update = (saved: boolean, key: string, id = itemId) => ({
    ...command(1),
    idempotencyKey: key,
    type: 'SET_WISHLIST_ITEM' as const,
    payload: { itemId: id, saved },
  });
  const added = applyOfficeCommand(initial, world(), update(true, 'wishlist:1'), now);
  assert.equal(added.ok, true);
  assert.deepEqual(added.profile.wishlistItemIds, [itemId]);
  assert.ok(isPlayerProfile(JSON.parse(JSON.stringify(added.profile)), 'shopper'));
  assert.equal(added.profile.walletBalance, initial.walletBalance);
  assert.equal(Object.hasOwn(added.world, 'wishlistItemIds'), false);
  const repeat = applyOfficeCommand(added.profile, world(), update(true, 'wishlist:2'), now);
  assert.deepEqual(repeat.profile.wishlistItemIds, [itemId]);
  const unknown = applyOfficeCommand(added.profile, world(), update(true, 'wishlist:3', 'missing-item'), now);
  assert.equal(unknown.ok, false);
  const removed = applyOfficeCommand(added.profile, world(), update(false, 'wishlist:4'), now);
  assert.deepEqual(removed.profile.wishlistItemIds, []);
});

test('public command parsing retains the single-unit fingerprint and validates quantity', () => {
  const single = parseCommandIntent({ command: command(1) });
  const batch = parseCommandIntent({ command: command(3) });
  assert.equal(canonicalFingerprint(single.type, single.payload), canonicalFingerprint('PURCHASE_ITEM', { itemId }));
  assert.notEqual(canonicalFingerprint(batch.type, batch.payload), canonicalFingerprint(single.type, single.payload));
  assert.throws(() => parseCommandIntent({ command: command(21) }));
});

test('cart recovery does not submit for another signed-in actor and cannot settle on a session error', async () => {
  const activeProfile = profile();
  const shared = world();
  let permitted = true;
  let errorCode = 'SESSION_CHANGED';
  let calls = 0;
  const client = {
    session: () => ({ id: activeProfile.playerId }),
    identity: { hasPermission: () => permitted },
    clock: { now: () => now },
    notify: () => {},
    submit: async () => {
      calls++;
      return { ok: false, errorCode, profile: activeProfile, world: shared };
    },
  } as unknown as OfficeClientPort;
  const actions = createCommerceActions(() => client);
  const quote = [{ itemId, quantity: 2, expectedUnitPrice: 45 }];
  assert.equal(await actions.purchaseCart(quote, 'cart:stable-attempt', 'another-actor'), 'pending');
  permitted = false;
  assert.equal(await actions.purchaseCart(quote, 'cart:stable-attempt', activeProfile.playerId), 'pending');
  assert.equal(calls, 0);
  permitted = true;
  assert.equal(await actions.purchaseCart(quote, 'cart:stable-attempt', activeProfile.playerId), 'pending');
  errorCode = 'UNAUTHENTICATED';
  assert.equal(await actions.purchaseCart(quote, 'cart:stable-attempt', activeProfile.playerId), 'pending');
  errorCode = 'SHOP_PRICE_CHANGED';
  assert.equal(await actions.purchaseCart(quote, 'cart:stable-attempt', activeProfile.playerId), 'rejected');
  assert.equal(calls, 3);
});
