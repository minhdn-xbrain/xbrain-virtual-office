import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShopCatalogRefresh, ShopTab } from '../modules/commerce/ui/ShopTab';
import { CATALOG_CATEGORY_LABELS_VI, officeCatalog } from '../modules/inventory';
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

test('native catalog refresh control communicates only real read states and never offers local retry', () => {
  const render = (state: 'ready' | 'loading' | 'error', refresh?: () => void) =>
    renderToStaticMarkup(createElement(ShopCatalogRefresh, { state, refresh }));
  const refresh = () => {};
  const ready = render('ready', refresh);
  assert.match(ready, /Tải lại danh mục/);
  assert.match(ready, /Đang hiển thị danh mục cửa hàng hiện có/);
  assert.doesNotMatch(ready, /role="alert"|Đang tải lại danh mục/);
  const pending = render('loading', refresh);
  assert.match(pending, /aria-disabled="true"/);
  assert.match(pending, /role="status">Đang tải lại danh mục cửa hàng/);
  assert.doesNotMatch(pending, /role="alert"|Thử tải lại/);
  const failed = render('error', refresh);
  assert.match(failed, /Thử tải lại danh mục/);
  assert.match(failed, /role="alert">Không thể tải lại danh mục cửa hàng. Đang dùng danh mục đã tải trước đó/);
  assert.doesNotMatch(failed, /Đang tải lại danh mục cửa hàng/);
  for (const state of ['ready', 'loading', 'error'] as const) {
    const local = render(state);
    assert.match(local, /Không thể tải lại thủ công trong phiên này/);
    assert.doesNotMatch(local, /<button|role="alert"|Đang tải lại danh mục cửa hàng/);
  }
});

test('catalog uses real built-ins in local view and distinguishes a no-match from an empty source', () => {
  const catalog = officeCatalog().filter((item) => item.capabilities.shop);
  assert.ok(catalog.length > 0);
  const view = (items: typeof catalog, query: string) =>
    renderToStaticMarkup(
      createElement(ShopTab, {
        initialQuery: query,
        categoryFilter: 'all',
        setCategoryFilter: () => {},
        walletBalance: 0,
        canPurchase: false,
        filteredCatalog: items,
        shopCatalog: items,
        avatarPresetId: 'minh',
        quantityOf: () => 0,
        activeSeasonalEvent: 'normal',
        busyItemId: null,
        handleBuy: async () => {},
        purchaseCart: async () => 'rejected' as const,
        wishlistItemIds: [],
        setWishlistItem: async () => {},
        ItemVoxelBadge: () => null,
        categoryLabels: CATALOG_CATEGORY_LABELS_VI,
      }),
    );
  const local = view(catalog, '');
  assert.ok(local.includes(catalog[0].nameVi));
  assert.match(local, /Không thể tải lại thủ công trong phiên này/);
  const noMatch = view(catalog, 'khongco-qa-catalog-search-match');
  assert.match(noMatch, /Không tìm thấy vật phẩm phù hợp với bộ lọc hiện tại/);
  assert.match(noMatch, /Xóa bộ lọc/);
  assert.doesNotMatch(noMatch, /Hiện không có vật phẩm trong danh mục cửa hàng/);
  const emptySource = view([], '');
  assert.match(emptySource, /Hiện không có vật phẩm trong danh mục cửa hàng/);
  assert.doesNotMatch(emptySource, /Không tìm thấy vật phẩm phù hợp|role="alert"/);
});
