import assert from 'node:assert/strict';
import test from 'node:test';
import { getShopCatalogPage } from '../modules/commerce/ui/shopCatalogPage';

test('shop pages preserve the full filtered and sorted input order without duplicates', () => {
  const items = Object.freeze(Array.from({ length: 56 }, (_, index) => 56 - index));
  const pages = [1, 2, 3, 4].map((page) => getShopCatalogPage(items, page));
  assert.deepEqual(
    pages.map(({ items: pageItems }) => pageItems.length),
    [15, 15, 15, 11],
  );
  assert.deepEqual(
    pages.map(({ page }) => page),
    [1, 2, 3, 4],
  );
  assert.ok(pages.every(({ pageCount }) => pageCount === 4));
  assert.deepEqual(
    pages.flatMap(({ items: pageItems }) => pageItems),
    items,
  );
});

test('shop pages clamp after the catalogue shrinks and handle empty or exact-multiple results', () => {
  const items = Array.from({ length: 30 }, (_, index) => index);
  assert.deepEqual(getShopCatalogPage(items, 4), { page: 2, pageCount: 2, items: items.slice(15) });
  assert.deepEqual(getShopCatalogPage(items, 0), { page: 1, pageCount: 2, items: items.slice(0, 15) });
  assert.deepEqual(getShopCatalogPage([], 4), { page: 1, pageCount: 1, items: [] });
});
