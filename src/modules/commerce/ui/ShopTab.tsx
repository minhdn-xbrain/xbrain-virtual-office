import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import {
  CatalogBrowseControls,
  compareCatalogItems,
  matchesCatalogText,
  type CatalogRankFilter,
  type CatalogSort,
} from '../../../ui/hud/CatalogBrowseControls';
import type { SeasonalEventId } from '../../../kernel/types/activity';
import {
  CATALOG_CATEGORIES,
  MAX_SHOP_CART_LINES,
  MAX_SHOP_PURCHASE_QUANTITY,
  type CatalogCategory,
  type CatalogItem,
  type QuotedShopCartLine,
} from '../../../kernel/types/inventory';
import type { ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { createCartRecovery, type CartRecoveryScope } from '../services/cartRecovery';

import { getShopCatalogPage } from './shopCatalogPage';

const pagerButtonClass = `inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-slate-700 hover:bg-slate-50 disabled:opacity-45 ${FOCUS_RING}`;

type CatalogReadState = 'ready' | 'loading' | 'error';

export function ShopCatalogRefresh({ refresh, state }: { refresh?: () => void; state: CatalogReadState }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        {refresh && (
          <button
            type="button"
            className={`${pagerButtonClass} text-xs font-semibold aria-disabled:opacity-45`}
            aria-disabled={state === 'loading'}
            onClick={refresh}
          >
            {state === 'error' ? 'Thử tải lại danh mục' : 'Tải lại danh mục'}
          </button>
        )}
        {(!refresh || state === 'ready') && (
          <p className="text-xs text-slate-600">
            {refresh
              ? 'Đang hiển thị danh mục cửa hàng hiện có.'
              : 'Đang hiển thị danh mục hiện có. Không thể tải lại thủ công trong phiên này.'}
          </p>
        )}
      </div>
      {refresh && state === 'loading' && <p role="status">Đang tải lại danh mục cửa hàng…</p>}
      {refresh && state === 'error' && (
        <p role="alert">Không thể tải lại danh mục cửa hàng. Đang dùng danh mục đã tải trước đó.</p>
      )}
    </div>
  );
}

const ItemModelPreview = lazy(() => import('../../../ui/shared/ItemModelPreview'));

interface ShopTabProps {
  initialQuery?: string;
  refreshCatalog?: () => Promise<void>;
  recoveryScope?: CartRecoveryScope;
  categoryFilter: 'all' | CatalogCategory;
  setCategoryFilter: (category: 'all' | CatalogCategory) => void;
  walletBalance: number;
  canPurchase: boolean;
  filteredCatalog: readonly ItemDefinition[];
  shopCatalog: readonly ItemDefinition[];
  avatarPresetId: string;
  buyAsGift?: (itemId: string, quantity: number) => void;
  quantityOf: (itemId: string) => number;
  activeSeasonalEvent: SeasonalEventId;
  busyItemId: string | null;
  handleBuy: (item: CatalogItem, quantity: number) => Promise<void>;
  purchaseCart: (
    lines: QuotedShopCartLine[],
    operationKey: string,
    expectedActorId: string,
  ) => Promise<'paid' | 'pending' | 'rejected'>;
  wishlistItemIds: readonly string[];
  setWishlistItem: (itemId: string, saved: boolean) => Promise<void>;
  ItemVoxelBadge: ComponentType<{ item: CatalogItem }>;
  categoryLabels: Record<CatalogCategory, string>;
}

export function ShopTab({
  categoryFilter,
  setCategoryFilter,
  walletBalance,
  canPurchase,
  filteredCatalog,
  shopCatalog,
  quantityOf,
  initialQuery = '',
  refreshCatalog,
  recoveryScope,
  activeSeasonalEvent,
  busyItemId,
  handleBuy,
  purchaseCart,
  ItemVoxelBadge,
  categoryLabels,
  wishlistItemIds,
  setWishlistItem,
  avatarPresetId,
  buyAsGift,
}: ShopTabProps) {
  const [query, setQuery] = useState(initialQuery);
  const [catalogReadState, setCatalogReadState] = useState<CatalogReadState>('ready');
  const catalogReadInFlight = useRef<object | undefined>(undefined);
  useEffect(
    () => () => {
      catalogReadInFlight.current = undefined;
    },
    [],
  );

  async function reloadCatalog() {
    if (!refreshCatalog || catalogReadInFlight.current) return;
    const operation = {};
    catalogReadInFlight.current = operation;
    try {
      const pending = refreshCatalog();
      setCatalogReadState('loading');
      await pending;
      if (catalogReadInFlight.current === operation) setCatalogReadState('ready');
    } catch {
      if (catalogReadInFlight.current === operation) setCatalogReadState('error');
    } finally {
      if (catalogReadInFlight.current === operation) catalogReadInFlight.current = undefined;
    }
  }

  const [rank, setRank] = useState<CatalogRankFilter>('all');
  const [sort, setSort] = useState<CatalogSort>('default');
  const [cart, setCart] = useState<Record<string, { item: CatalogItem; quantity: number }>>({});
  const [confirmCart, setConfirmCart] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const checkoutInFlight = useRef(false);
  const recovery = recoveryScope ? createCartRecovery(recoveryScope) : null;
  const [recoveryState, setRecoveryState] = useState(() => recovery?.read() ?? { status: 'empty' as const });
  const pendingCheckout = recoveryState.status === 'pending' ? recoveryState.attempt : null;
  const recoveryBlocked = recoveryState.status === 'blocked';
  const purchaseLocked = checkingOut || Boolean(pendingCheckout) || recoveryBlocked;
  const [reviewItemId, setReviewItemId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const currentItems = new Map(shopCatalog.map((item) => [item.id, item]));
  const cartEntries = Object.values(cart).map(({ item: added, quantity }) => {
    const current = currentItems.get(added.id);
    const unavailable = !current || (!current.consumable && (quantity > 1 || quantityOf(current.id) > 0));
    return { item: current ?? added, quantity, unavailable, priceChanged: current && current.price !== added.price };
  });
  const cartQuote = cartEntries.map(({ item, quantity }) => ({
    itemId: item.id,
    quantity,
    expectedUnitPrice: item.price,
  }));
  const quoteKey = JSON.stringify(cartQuote);
  const cartUnavailable = cartEntries.some(({ unavailable }) => unavailable);
  const cartTotal = cartEntries.reduce((total, line) => total + line.item.price * line.quantity, 0);
  const cartTotalUnits = cartEntries.reduce((sum, line) => sum + line.quantity, 0);
  const checkout = async () => {
    if (!canPurchase || !recovery || !recoveryScope || checkoutInFlight.current || busyItemId) return;
    const saved = recovery.read();
    setRecoveryState(saved);
    if (saved.status === 'blocked') return;
    // If another mount stored an attempt since this render, ask the operator
    // to review it first. A fresh-confirm button must not submit an unseen quote.
    if (saved.status === 'pending' && saved.attempt.key !== pendingCheckout?.key) return;
    if (saved.status === 'empty' && pendingCheckout) return;
    if (
      saved.status === 'empty' &&
      (!cartEntries.length || cartUnavailable || cartTotal > walletBalance || confirmCart !== quoteKey)
    )
      return;
    const attempt =
      saved.status === 'pending' ? saved.attempt : { lines: cartQuote, key: `cart:${crypto.randomUUID()}` };
    if (saved.status === 'empty' && !recovery.begin(attempt)) {
      const actual = recovery.read();
      setRecoveryState(actual.status === 'pending' ? actual : { status: 'blocked' });
      return;
    }
    checkoutInFlight.current = true;
    setCheckingOut(true);
    setRecoveryState({ status: 'pending', attempt });
    try {
      const result = await purchaseCart(attempt.lines, attempt.key, recoveryScope.actorId);
      if (result !== 'pending') setRecoveryState(recovery.complete(attempt.key));
      if (result === 'paid') setCart({});
    } catch {
      // The request could have been committed before the response was lost.
      setRecoveryState({ status: 'pending', attempt });
    } finally {
      setConfirmCart(null);
      checkoutInFlight.current = false;
      setCheckingOut(false);
    }
  };
  const [savedOnly, setSavedOnly] = useState(false);
  const [updatingWishlist, setUpdatingWishlist] = useState<string | null>(null);
  const wishlist = new Set(wishlistItemIds);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [ownership, setOwnership] = useState<'all' | 'owned' | 'unowned'>('all');
  const hasActiveFilters =
    categoryFilter !== 'all' || rank !== 'all' || query.trim() !== '' || savedOnly || ownership !== 'all';
  const clearFilters = () => {
    setCategoryFilter('all');
    setRank('all');
    setSort('default');
    setQuery('');
    setSavedOnly(false);
    setOwnership('all');
  };
  const visibleCatalog = filteredCatalog
    .filter(
      (item) =>
        (categoryFilter === 'all' || item.category === categoryFilter) &&
        (rank === 'all' || item.rank === rank) &&
        matchesCatalogText(item, query),
    )
    .filter((item) => !savedOnly || wishlist.has(item.id))
    .filter((item) => ownership === 'all' || quantityOf(item.id) > 0 === (ownership === 'owned'))
    .sort((a, b) => compareCatalogItems(a, b, sort));
  const browseKey = JSON.stringify([initialQuery, categoryFilter, rank, query, sort, savedOnly, ownership]);
  const [pagination, setPagination] = useState({ browseKey, requestedPage: 1 });
  const pageSummaryRef = useRef<HTMLSpanElement>(null);
  const catalogPage = getShopCatalogPage(
    visibleCatalog,
    pagination.browseKey === browseKey ? pagination.requestedPage : 1,
  );
  // Reconcile during render so a filter change or shrinking projection never paints a stale page.
  if (pagination.browseKey !== browseKey || pagination.requestedPage !== catalogPage.page) {
    setPagination({ browseKey, requestedPage: catalogPage.page });
  }
  const turnPage = (direction: -1 | 1) => {
    const nextPage = catalogPage.page + direction;
    if (nextPage < 1 || nextPage > catalogPage.pageCount) return;
    // The clicked button becomes disabled at this boundary. Preserve focus in the pager.
    if (direction === -1 ? nextPage === 1 : nextPage === catalogPage.pageCount) {
      pageSummaryRef.current?.focus();
    }
    setPagination({ browseKey, requestedPage: nextPage });
  };
  const previewItem = previewId ? (filteredCatalog.find((item) => item.id === previewId) ?? null) : null;
  const toggleWishlist = async (itemId: string) => {
    if (!canPurchase || updatingWishlist) return;
    setUpdatingWishlist(itemId);
    try {
      await setWishlistItem(itemId, !wishlist.has(itemId));
    } finally {
      setUpdatingWishlist(null);
    }
  };
  const categories = [
    { id: 'all', labelVi: 'Tất cả' },
    ...CATALOG_CATEGORIES.filter((id) => filteredCatalog.some((item) => item.category === id)).map((id) => ({
      id,
      labelVi: categoryLabels[id],
    })),
  ] satisfies Array<{ id: 'all' | CatalogCategory; labelVi: string }>;
  return (
    <div className="space-y-4">
      <ShopCatalogRefresh refresh={refreshCatalog ? reloadCatalog : undefined} state={catalogReadState} />
      {/* Category Filter Strip */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter(cat.id)}
            data-testid={`shop-filter-${cat.id}`}
            className={`min-h-[36px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
              categoryFilter === cat.id
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {cat.labelVi}
          </button>
        ))}
      </div>

      <CatalogBrowseControls
        query={query}
        setQuery={setQuery}
        rank={rank}
        setRank={setRank}
        sort={sort}
        setSort={setSort}
        withPrice
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
          Sở hữu
          <select
            className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-slate-900 ${FOCUS_RING}`}
            value={ownership}
            onChange={(event) => setOwnership(event.currentTarget.value as typeof ownership)}
          >
            <option value="all">Tất cả</option>
            <option value="owned">Đã sở hữu</option>
            <option value="unowned">Chưa sở hữu</option>
          </select>
        </label>
        {canPurchase ? (
          <label className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#223042]"
              checked={savedOnly}
              onChange={(event) => setSavedOnly(event.currentTarget.checked)}
            />
            Danh sách mong muốn riêng tư ({wishlist.size})
          </label>
        ) : (
          <p className="text-xs text-slate-600">Đăng nhập với tài khoản nhân viên có quyền mua để sử dụng cửa hàng.</p>
        )}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      {visibleCatalog.length === 0 && (!refreshCatalog || catalogReadState === 'ready') && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600"
        >
          <span>
            {shopCatalog.length === 0
              ? 'Hiện không có vật phẩm trong danh mục cửa hàng.'
              : 'Không tìm thấy vật phẩm phù hợp với bộ lọc hiện tại.'}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 ${FOCUS_RING}`}
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}

      {recoveryBlocked && (
        <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Không thể lưu hoặc đọc trạng thái thanh toán trong trình duyệt này. Hãy kiểm tra Lịch sử trước khi mua lại.
        </p>
      )}
      {(cartEntries.length > 0 || pendingCheckout) && (
        <section aria-label="Giỏ hàng" className="space-y-2.5 rounded-xl border border-slate-300 bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              {pendingCheckout
                ? 'Thanh toán giỏ hàng đang chờ'
                : `Giỏ hàng (${cartEntries.length} loại · ${cartTotalUnits} món)`}
            </h3>
            <span className="text-xs font-semibold text-amber-800">
              Tổng:{' '}
              {(
                pendingCheckout?.lines.reduce((sum, line) => sum + line.quantity * line.expectedUnitPrice, 0) ??
                cartTotal
              ).toLocaleString('vi-VN')}{' '}
              OC
            </span>
          </div>
          <ul className="space-y-1.5">
            {pendingCheckout
              ? pendingCheckout.lines.map((line) => (
                  <li key={line.itemId} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm text-slate-800">
                    {line.quantity} × {currentItems.get(line.itemId)?.nameVi ?? line.itemId} (
                    {(line.quantity * line.expectedUnitPrice).toLocaleString('vi-VN')} OC)
                  </li>
                ))
              : cartEntries.map(({ item, quantity, unavailable, priceChanged }) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm"
                  >
                    <span className="text-slate-800">
                      {quantity} × {item.nameVi}
                      <span className="ml-1.5 text-xs text-slate-600">
                        {unavailable
                          ? 'Không còn mua được'
                          : `(${(item.price * quantity).toLocaleString('vi-VN')} OC${priceChanged ? ', giá mới' : ''})`}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={purchaseLocked}
                      aria-label={`Bỏ ${item.nameVi} khỏi giỏ`}
                      onClick={() => {
                        setConfirmCart(null);
                        setCart((previous) => {
                          const next = { ...previous };
                          delete next[item.id];
                          return next;
                        });
                      }}
                      className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
                    >
                      Bỏ
                    </button>
                  </li>
                ))}
          </ul>
          {!pendingCheckout && cartUnavailable && (
            <p role="status" className="text-xs text-amber-900">
              Bỏ món không còn mua được trước khi thanh toán.
            </p>
          )}
          {pendingCheckout ? (
            <div className="space-y-2">
              <p role="status" className="text-xs text-amber-900">
                {checkingOut
                  ? 'Đang xác nhận thanh toán…'
                  : 'Chưa xác nhận được thanh toán. Kiểm tra lại giao dịch ban đầu trước khi chỉnh giỏ hoặc mua tiếp.'}
              </p>
              <button
                type="button"
                disabled={!canPurchase || checkingOut || Boolean(busyItemId)}
                onClick={() => void checkout()}
                className={`min-h-9 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white disabled:bg-slate-500 ${FOCUS_RING}`}
              >
                {checkingOut ? 'Đang kiểm tra…' : 'Kiểm tra lại giao dịch'}
              </button>
            </div>
          ) : confirmCart === quoteKey && !cartUnavailable ? (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-slate-800">
              <p className="font-semibold">
                Xác nhận thanh toán {cartTotalUnits} vật phẩm · Tổng {cartTotal.toLocaleString('vi-VN')} OC
              </p>
              <p>
                Số dư hiện tại: <strong>{walletBalance.toLocaleString('vi-VN')} OC</strong> · Còn lại sau khi mua:{' '}
                <strong>{Math.max(0, walletBalance - cartTotal).toLocaleString('vi-VN')} OC</strong>
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={purchaseLocked || Boolean(busyItemId) || cartTotal > walletBalance}
                  onClick={() => void checkout()}
                  className={`min-h-9 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-500 ${FOCUS_RING}`}
                >
                  {checkingOut ? 'Đang thanh toán…' : `Xác nhận trả ${cartTotal.toLocaleString('vi-VN')} OC`}
                </button>
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={() => setConfirmCart(null)}
                  className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
                >
                  Hủy
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={
                !canPurchase || purchaseLocked || Boolean(busyItemId) || cartUnavailable || cartTotal > walletBalance
              }
              onClick={() => setConfirmCart(quoteKey)}
              className={`min-h-9 rounded-lg bg-[#223042] px-3.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-500 ${FOCUS_RING}`}
            >
              {cartTotal > walletBalance
                ? `Thiếu ${(cartTotal - walletBalance).toLocaleString('vi-VN')} OC`
                : `Xem thanh toán (${cartTotal.toLocaleString('vi-VN')} OC)`}
            </button>
          )}
        </section>
      )}

      {/* Dedicated Full-Width 3D Preview Panel (avoids stretching neighbor cards in the grid) */}
      {previewItem && (
        <Suspense
          fallback={
            <p role="status" className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
              Đang tải mô hình…
            </p>
          }
        >
          <ItemModelPreview
            key={previewItem.id}
            item={previewItem}
            avatarPresetId={avatarPresetId}
            onClose={() => setPreviewId(null)}
          />
        </Suspense>
      )}

      {/* Catalog Grid */}
      <nav
        aria-label="Trang danh mục cửa hàng"
        className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
      >
        <span ref={pageSummaryRef} tabIndex={-1} role="status" className={FOCUS_RING}>
          {visibleCatalog.length} vật phẩm · Trang {catalogPage.page}/{catalogPage.pageCount}
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Trang trước"
            className={pagerButtonClass}
            disabled={catalogPage.page <= 1}
            onClick={() => turnPage(-1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Trang sau"
            className={pagerButtonClass}
            disabled={catalogPage.page >= catalogPage.pageCount}
            onClick={() => turnPage(1)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </nav>
      <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
        {catalogPage.items.map((item) => {
          const qty = quantityOf(item.id);
          const alreadyOwned = !item.consumable && qty > 0;
          const quantity = item.consumable ? (quantities[item.id] ?? 1) : 1;
          const inCart = cart[item.id]?.quantity ?? 0;
          const canAddToCart =
            canPurchase &&
            !purchaseLocked &&
            !alreadyOwned &&
            (inCart > 0 || cartEntries.length < MAX_SHOP_CART_LINES) &&
            inCart + quantity <= (item.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1);
          const reviewOpen = reviewItemId === item.id;
          const total = item.price * quantity;
          const remainingAfterBuy = walletBalance - total;
          const canAfford = walletBalance >= total;
          const canBuyItem = canPurchase && !purchaseLocked && !alreadyOwned && canAfford && !busyItemId;
          const isFeaturedSeasonal = activeSeasonalEvent !== 'normal' && item.seasonalEventId === activeSeasonalEvent;

          const buyTitle = alreadyOwned
            ? 'Bạn đã sở hữu vật phẩm này'
            : !canAfford
              ? `Không đủ OC (cần thêm ${total - walletBalance} OC)`
              : `Mua ${quantity} × ${item.nameVi} với giá ${total} OC`;

          return (
            <div
              key={item.id}
              data-testid={`shop-item-${item.id}`}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition-shadow hover:shadow-sm ${
                isFeaturedSeasonal ? 'border-rose-300 bg-rose-50/50' : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start gap-3">
                <ItemVoxelBadge item={item} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold leading-snug text-slate-900">{item.nameVi}</h3>
                    {canPurchase && (
                      <button
                        type="button"
                        aria-label={`Lưu ${item.nameVi} vào danh sách mong muốn`}
                        aria-pressed={wishlist.has(item.id)}
                        disabled={updatingWishlist !== null}
                        onClick={() => void toggleWishlist(item.id)}
                        className={`flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-base text-slate-800 hover:bg-slate-50 ${FOCUS_RING}`}
                      >
                        <span aria-hidden="true">{wishlist.has(item.id) ? '★' : '☆'}</span>
                      </button>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <ItemRankBadge rank={item.rank} />
                    {isFeaturedSeasonal && (
                      <span className="shrink-0 rounded bg-rose-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Mùa lễ
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">{item.descriptionVi}</p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                <span className="text-xs font-bold text-amber-800">
                  {total.toLocaleString('vi-VN')} OC
                  {qty > 0 && <span className="ml-1.5 text-[11px] font-semibold text-emerald-700">(Có {qty})</span>}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    aria-expanded={previewId === item.id}
                    aria-label={`Xem mô hình ${item.nameVi}`}
                    onClick={() => setPreviewId(previewId === item.id ? null : item.id)}
                    className={`min-h-9 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                      previewId === item.id
                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {previewId === item.id ? 'Đóng mô hình' : 'Xem mô hình'}
                  </button>
                  {buyAsGift && item.capabilities.gift && (
                    <button
                      type="button"
                      disabled={purchaseLocked}
                      onClick={() => buyAsGift(item.id, quantity)}
                      className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}
                    >
                      Mua làm quà
                    </button>
                  )}
                  {item.consumable && (
                    <label className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                      SL
                      <select
                        aria-label={`Số lượng ${item.nameVi}`}
                        className={`min-h-9 rounded-lg border border-slate-300 bg-white px-1.5 ${FOCUS_RING}`}
                        value={quantity}
                        disabled={!canPurchase || busyItemId === item.id || reviewOpen}
                        onChange={(event) => {
                          const value = Number(event.currentTarget.value);
                          setQuantities((previous) => ({ ...previous, [item.id]: value }));
                        }}
                      >
                        {Array.from({ length: MAX_SHOP_PURCHASE_QUANTITY }, (_, index) => (
                          <option key={index + 1} value={index + 1}>
                            {index + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={!canAddToCart}
                    onClick={() => {
                      setConfirmCart(null);
                      setCart((previous) => {
                        const current = previous[item.id]?.quantity ?? 0;
                        if (
                          (!current && Object.keys(previous).length >= MAX_SHOP_CART_LINES) ||
                          current + quantity > (item.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1)
                        )
                          return previous;
                        return { ...previous, [item.id]: { item, quantity: current + quantity } };
                      });
                    }}
                    aria-label={`Thêm ${item.nameVi} vào giỏ`}
                    className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`}
                  >
                    + Giỏ{inCart > 0 ? ` (${inCart})` : ''}
                  </button>
                  <button
                    type="button"
                    disabled={!canBuyItem}
                    aria-expanded={reviewOpen}
                    onClick={() => {
                      if (!canBuyItem || checkoutInFlight.current) return;
                      setReviewItemId(reviewOpen ? null : item.id);
                    }}
                    data-testid={`buy-item-${item.id}`}
                    title={buyTitle}
                    className={`min-h-9 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                      alreadyOwned
                        ? 'cursor-default border border-emerald-200 bg-emerald-50 text-emerald-800'
                        : canAfford
                          ? 'bg-[#223042] text-white hover:bg-[#192433]'
                          : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {alreadyOwned
                      ? 'Đã sở hữu'
                      : !canAfford
                        ? 'Thiếu OC'
                        : item.consumable
                          ? `Xem mua (+${quantity})`
                          : 'Xem mua'}
                  </button>
                </div>
              </div>
              {reviewOpen && (
                <section
                  aria-label={`Xác nhận mua ${item.nameVi}`}
                  className="mt-2.5 space-y-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-xs text-slate-800"
                >
                  <p className="font-semibold">
                    {quantity} × {item.nameVi}
                    {quantity > 1 ? ` (${item.price.toLocaleString('vi-VN')} OC/món)` : ''} · Tổng{' '}
                    {total.toLocaleString('vi-VN')} OC
                  </p>
                  <p className="text-slate-700">
                    Số dư hiện tại: <strong>{walletBalance.toLocaleString('vi-VN')} OC</strong> · Còn lại dự kiến:{' '}
                    <strong>{Math.max(0, remainingAfterBuy).toLocaleString('vi-VN')} OC</strong>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!canBuyItem}
                      onClick={() => {
                        if (!canBuyItem || checkoutInFlight.current) return;
                        setReviewItemId(null);
                        void handleBuy(item, quantity);
                      }}
                      className={`min-h-9 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-500 ${FOCUS_RING}`}
                    >
                      Xác nhận mua
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewItemId(null)}
                      className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
                    >
                      Hủy
                    </button>
                  </div>
                </section>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
