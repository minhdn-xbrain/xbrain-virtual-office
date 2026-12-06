import assert from 'node:assert/strict';
import test from 'node:test';
import { OFFICE_COLLECTIONS } from '../modules/commerce';
import { ITEM_RANKS, ITEM_RANK_METADATA, compareItemRanks } from '../kernel/types/itemRank';
import { ITEM_CATALOG, getCatalogItemById } from '../modules/inventory/domain/itemCatalog';
import { compareCatalogItems, matchesCatalogText } from '../ui/hud/CatalogBrowseControls';

test('collection definitions use unique IDs, valid items and positive rewards', () => {
  assert.ok(OFFICE_COLLECTIONS.length >= 8);
  assert.equal(new Set(OFFICE_COLLECTIONS.map((collection) => collection.id)).size, OFFICE_COLLECTIONS.length);
  for (const collection of OFFICE_COLLECTIONS) {
    const ids = [...collection.itemIds, ...(collection.optionalIds ?? [])];
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(collection.itemIds.length > 0 && collection.reward > 0);
    assert.ok(
      ids.every((id) => getCatalogItemById(id)),
      collection.id,
    );
  }
});

test('every catalog ID resolves and has canonical, ordered rank metadata', () => {
  assert.equal(new Set(ITEM_CATALOG.map((item) => item.id)).size, ITEM_CATALOG.length);
  for (const item of ITEM_CATALOG) {
    assert.equal(getCatalogItemById(item.id), item);
    assert.ok(ITEM_RANK_METADATA[item.rank].nameVi);
  }
  for (const [index, rank] of ITEM_RANKS.entries()) {
    assert.equal(ITEM_RANK_METADATA[rank].order, index);
    if (index > 0) assert.ok(compareItemRanks(rank, ITEM_RANKS[index - 1]) > 0);
  }
});

test('catalog search recognizes Vietnamese without accents and sorts by rarity', () => {
  const lowerRank = getCatalogItemById('decor-cactus-mini')!;
  const higherRank = getCatalogItemById('pet-shiba-red')!;
  assert.ok(matchesCatalogText(lowerRank, 'xuong rong'));
  assert.ok(!matchesCatalogText(lowerRank, 'xuong rong shiba'));
  assert.ok(compareCatalogItems(higherRank, lowerRank, 'rankDesc') < 0);
});
