import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CloudflarePersistenceAdapter } from '../infrastructure/cloudflare/persistence/CloudflarePersistenceAdapter';
import { InventoryTab } from '../modules/inventory/ui/InventoryTab';
import { clearOfficeSession, hydrateOfficeSession, getManualCloudflareSnapshotRefresh } from '../app/officeSession';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from '../../shared/world/persistenceDefaults';
import { persistenceAdapter, setPersistenceAdapter } from '../app/persistenceAdapter';
import type { SessionUser } from '../kernel/types/identity';
import { useInventoryStore } from '../modules/inventory/store/useInventoryStore';
import type { CatalogRevision } from '../kernel/types/catalogManagement';
import { getItemDefinition } from '../modules/inventory/domain/itemCatalog';
import {
  DEFAULT_INVENTORY_BROWSE,
  filterInventoryTiles,
  INVENTORY_PAGE_SIZE,
  inventoryCategoryOptions,
  updateInventoryFilters,
} from '../modules/inventory/ui/inventoryBrowse';

test('inventory categories and combined filters use the effective definitions of owned instances and stacks', () => {
  const id = 'decor-cactus-mini';
  const original = getItemDefinition(id)!;
  assert.equal(original.category, 'desk_decor');
  const revision: CatalogRevision = {
    itemId: id,
    templateId: id,
    version: 2,
    category: 'collectible',
    nameVi: 'Xương rồng phiên bản sưu tầm',
    descriptionVi: 'Phiên bản kiểm thử',
    rank: original.rank,
    price: original.price + 1,
    ...original.palette,
    shop: true,
    retired: false,
  };
  const tiles = [
    { key: 'owned-original', item: getItemDefinition(id, [revision], 1)! },
    { key: 'owned-current', item: getItemDefinition(id, [revision], 2)! },
    { key: 'stack', item: getItemDefinition('gift-iced-milk-coffee')! },
  ];
  const keys = (results: typeof tiles) => results.map((tile) => tile.key);
  assert.deepEqual(inventoryCategoryOptions(tiles), ['desk_decor', 'gift', 'collectible']);
  assert.deepEqual(keys(filterInventoryTiles(tiles, DEFAULT_INVENTORY_BROWSE, [])), keys(tiles));

  const filtered = updateInventoryFilters(
    { ...DEFAULT_INVENTORY_BROWSE, limit: 240 },
    {
      category: 'collectible',
      query: 'suu tam',
      rank: original.rank,
      favoritesOnly: true,
      sort: 'name',
    },
  );
  assert.equal(filtered.limit, INVENTORY_PAGE_SIZE);
  assert.deepEqual(keys(filterInventoryTiles(tiles, filtered, [id])), ['owned-current']);
  assert.deepEqual(keys(filterInventoryTiles(tiles, filtered, [])), []);
  assert.deepEqual(keys(filterInventoryTiles(tiles, { ...filtered, category: 'desk_decor' }, [id])), []);
  const reset = updateInventoryFilters(filtered, DEFAULT_INVENTORY_BROWSE);
  assert.deepEqual(reset, DEFAULT_INVENTORY_BROWSE);
  assert.deepEqual(keys(filterInventoryTiles(tiles, reset, [])), keys(tiles));
});

test('inventory revalidation uses the office snapshot, keeps the last owned projection on failure and retries', async (t) => {
  const originalAdapter = persistenceAdapter;
  const adapter = new CloudflarePersistenceAdapter();
  const now = Date.UTC(2026, 11, 7, 5);
  const actor: SessionUser = {
    id: 'employee:inventory-browse',
    username: 'inventory-browse',
    displayName: 'Inventory Browse',
    accountType: 'employee',
    roles: ['employee'],
    avatarPresetId: 'minh',
    clothingColorId: 'sky',
    createdAt: now,
  };
  const before = [{ itemId: 'decor-cactus-mini', acquiredAt: now, quantity: 1 }];
  const after = [...before, { itemId: 'gift-iced-milk-coffee', acquiredAt: now, quantity: 2 }];
  let attempt = 0;
  const failure = new Error('Office snapshot failed');
  adapter.loadSnapshot = async (id) => {
    assert.equal(id, actor.id);
    attempt++;
    if (attempt === 2) throw failure;
    return {
      profile: { ...createEphemeralGuestProfile(id, now), inventory: attempt === 1 ? before : after },
      world: createDefaultOfficeWorldState(true, now),
      revision: attempt,
      serverTimestamp: now + attempt,
      timeZone: 'Asia/Ho_Chi_Minh',
    };
  };
  setPersistenceAdapter(adapter);
  t.after(() => {
    clearOfficeSession();
    setPersistenceAdapter(originalAdapter);
  });

  await hydrateOfficeSession(actor);
  const refreshInventory = getManualCloudflareSnapshotRefresh(actor.id);
  assert.ok(refreshInventory);
  assert.deepEqual(useInventoryStore.getState().inventory, before);
  await assert.rejects(refreshInventory(), (error) => error === failure);
  assert.deepEqual(useInventoryStore.getState().inventory, before);
  await refreshInventory();
  assert.deepEqual(useInventoryStore.getState().inventory, after);
  assert.equal(attempt, 3, 'one initial snapshot and two real calls to the existing refresh adapter');
});

test('inventory without manual snapshot capability renders its current projection without a retry or spinner', () => {
  const item = getItemDefinition('gift-iced-milk-coffee')!;
  const html = renderToStaticMarkup(
    createElement(InventoryTab, {
      ownedItems: [{ entry: { itemId: item.id, quantity: 1, acquiredAt: 0 }, item }],
      character: null,
      equippedPet: null,
      walletBalance: 0,
      avatarCosmetics: {},
      usedQuantity: () => 0,
      openShop: () => {},
      openGifts: () => {},
      openMarket: () => {},
      openDeskEditor: () => {},
      handleEquipAvatarStyle: async () => {},
      handleSelectPetFromInventory: async () => {},
      handleSelectPetAccessory: async () => {},
    }),
  );
  assert.ok(html.includes(item.nameVi));
  assert.match(html, /Không thể tải lại thủ công trong phiên này/);
  assert.doesNotMatch(html, /Tải lại kho đồ|Thử tải lại kho đồ|Đang tải lại kho đồ/);
});
