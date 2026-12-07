import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocalOfficePersistence } from '../app/localPersistence';
import {
  clearOfficeSession,
  hydrateOfficeSession,
  readOfficeSnapshot,
  refreshOfficeSession,
} from '../app/officeSession';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from '../app/persistenceDefaults';
import { persistenceAdapter, setPersistenceAdapter } from '../app/persistenceAdapter';
import type { PersistencePort } from '../kernel/ports/PersistencePort';
import type { SessionUser } from '../kernel/types/identity';
import { useInventoryStore } from '../modules/inventory/store/useInventoryStore';
import type { CatalogRevision } from '../kernel/types/catalogManagement';
import { getItemDefinition } from '../modules/inventory/domain/itemCatalog';
import {
  DEFAULT_INVENTORY_BROWSE,
  filterInventoryTiles,
  INVENTORY_PAGE_SIZE,
  inventoryCategoryOptions,
  refreshOwnedInventory,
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

test('inventory refresh cannot treat a scope mismatch, session loss, or same-actor relogin as success', async () => {
  let active: { id: string } | null = null;
  const read = () => active;
  let calls = 0;
  const refresh = async () => {
    calls++;
  };
  assert.throws(() => refreshOwnedInventory('employee:mine', read, refresh), /not active/);
  active = { id: 'employee:other' };
  assert.throws(() => refreshOwnedInventory('employee:mine', read, refresh), /not active/);
  assert.equal(calls, 0, 'no read started for the wrong or missing actor');

  active = { id: 'employee:mine' };
  await refreshOwnedInventory('employee:mine', read, refresh);
  assert.equal(calls, 1);

  for (const next of [null, { id: 'employee:other' }, { id: 'employee:mine' }]) {
    active = { id: 'employee:mine' };
    let settle!: () => void;
    const inFlight = refreshOwnedInventory(
      'employee:mine',
      read,
      () =>
        new Promise<void>((resolve) => {
          settle = resolve;
        }),
    );
    active = next;
    settle();
    await assert.rejects(inFlight, /session changed/);
  }
});

test('inventory refresh propagates the existing read failure rather than treating it as loaded-empty', async () => {
  const session = { id: 'employee:mine' };
  const rejection = new Error('Snapshot read failed');
  await assert.rejects(
    refreshOwnedInventory(
      session.id,
      () => session,
      async () => {
        throw rejection;
      },
    ),
    (error) => error === rejection,
  );
});

test('inventory revalidation uses the office snapshot, keeps the last owned projection on failure and retries', async (t) => {
  const originalAdapter = persistenceAdapter;
  const adapter: PersistencePort = createLocalOfficePersistence({ storage: null });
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
    };
  };
  setPersistenceAdapter(adapter);
  t.after(() => {
    clearOfficeSession();
    setPersistenceAdapter(originalAdapter);
  });

  await hydrateOfficeSession(actor);
  const readOwnSession = () => readOfficeSnapshot().sessionUser;
  const refreshInventory = () => refreshOwnedInventory(actor.id, readOwnSession, refreshOfficeSession);
  assert.deepEqual(useInventoryStore.getState().inventory, before);
  await assert.rejects(refreshInventory(), (error) => error === failure);
  assert.deepEqual(useInventoryStore.getState().inventory, before);
  await refreshInventory();
  assert.deepEqual(useInventoryStore.getState().inventory, after);
  assert.equal(attempt, 3, 'one initial snapshot and two real calls to the existing refresh adapter');
});
