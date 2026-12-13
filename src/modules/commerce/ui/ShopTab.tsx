import { useCatalogDetail } from '../../../ui/shared/useCatalogDetail';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { Gift, RefreshCw, Search, ShoppingBag, Sparkles, Star } from 'lucide-react';
import {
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
import { ITEM_RANKS, ITEM_RANK_METADATA } from '../../../kernel/types/itemRank';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import {
  ENHANCEMENT_PREVIEW_TIERS,
  bindCatalogGridKeyboard,
  catalogGridColumns,
  resolveSelectedKey,
  stepGridSelection,
  type GridNavigationDirection,
} from '../../../ui/shared/catalogPreviewNavigation';
import { createCartRecovery, type CartRecoveryScope } from '../services/cartRecovery';

const VoxelPreviewStage = lazy(() => import('../../../ui/shared/VoxelPreviewStage'));

const controlButtonClass = `inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d8cfc2] bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-[#f4efe6] disabled:opacity-45 ${FOCUS_RING}`;
const selectInputClass = `min-h-8 rounded-lg border border-[#d8cfc2] bg-white px-2 text-xs font-medium text-slate-800 ${FOCUS_RING}`;

type CatalogReadState = 'ready' | 'loading' | 'error';

export function ShopCatalogRefresh({ refresh, state }: { refresh?: () => void; state: CatalogReadState }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {refresh && (
        <button
          type="button"
          className={`${controlButtonClass} aria-disabled:opacity-45`}
          aria-disabled={state === 'loading'}
          onClick={refresh}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${state === 'loading' ? 'animate-spin' : ''}`} aria-hidden="true" />
          {state === 'error' ? 'Thử tải lại danh mục' : 'Tải lại danh mục'}
        </button>
      )}
      {(!refresh || state === 'ready') && (
        <p className="text-[11px] text-slate-500">
          {refresh
            ? 'Đang hiển thị danh mục cửa hàng hiện có.'
            : 'Đang hiển thị danh mục hiện có. Không thể tải lại thủ công trong phiên này.'}
        </p>
      )}
      {refresh && state === 'loading' && (
        <p className="text-[11px] font-medium text-slate-600" role="status">
          Đang tải lại danh mục cửa hàng…
        </p>
      )}
      {refresh && state === 'error' && (
        <p className="text-[11px] font-medium text-rose-700" role="alert">
          Không thể tải lại danh mục cửa hàng. Đang dùng danh mục đã tải trước đó.
        </p>
      )}
    </div>
  );
}

interface ShopTabProps {
  active?: boolean;
  initialQuery?: string;
  offersPanel?: ReactNode;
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
  equippedItemIds?: ReadonlySet<string>;
  ItemVoxelBadge: ComponentType<{ item: CatalogItem; compact?: boolean }>;
  categoryLabels: Record<CatalogCategory, string>;
}

export function ShopTab({
  active = true,
  categoryFilter,
  setCategoryFilter,
  walletBalance,
  canPurchase,
  filteredCatalog,
  shopCatalog,
  quantityOf,
  initialQuery = '',
  offersPanel,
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
  equippedItemIds,
  avatarPresetId,
  buyAsGift,
}: ShopTabProps) {
  const [query, setQuery] = useState(initialQuery);
  const [catalogReadState, setCatalogReadState] = useState<CatalogReadState>('ready');
  const catalogReadInFlight = useRef<object | undefined>(undefined);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const { containerRef, detailRef, detailOpen, openDetail, closeDetail } = useCatalogDetail();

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
  const [preferredItemId, setPreferredItemId] = useState<string | null>(null);
  const [previewEnhancement, setPreviewEnhancement] = useState<number>(0);
  const [showOffers, setShowOffers] = useState(false);

  const [savedOnly, setSavedOnly] = useState(false);
  const [updatingWishlist, setUpdatingWishlist] = useState<string | null>(null);
  const wishlist = useMemo(() => new Set(wishlistItemIds), [wishlistItemIds]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [ownership, setOwnership] = useState<'all' | 'owned' | 'unowned'>('all');

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const currentItems = useMemo(() => new Map(shopCatalog.map((item) => [item.id, item])), [shopCatalog]);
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
      setRecoveryState({ status: 'pending', attempt });
    } finally {
      setConfirmCart(null);
      checkoutInFlight.current = false;
      setCheckingOut(false);
    }
  };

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

  const visibleCatalog = useMemo(
    () =>
      filteredCatalog
        .filter(
          (item) =>
            (categoryFilter === 'all' || item.category === categoryFilter) &&
            (rank === 'all' || item.rank === rank) &&
            matchesCatalogText(item, query),
        )
        .filter((item) => !savedOnly || wishlist.has(item.id))
        .filter((item) => ownership === 'all' || quantityOf(item.id) > 0 === (ownership === 'owned'))
        .sort((a, b) => compareCatalogItems(a, b, sort)),
    [categoryFilter, filteredCatalog, ownership, quantityOf, query, rank, savedOnly, sort, wishlist],
  );

  // Auto-select first visible item on open or whenever filter hides current selection
  const visibleKeys = useMemo(() => visibleCatalog.map((item) => ({ key: item.id })), [visibleCatalog]);
  const selectedId = resolveSelectedKey(visibleKeys, preferredItemId);
  const selectedIndex = selectedId ? visibleCatalog.findIndex((item) => item.id === selectedId) : -1;
  const selectedItem = selectedIndex >= 0 ? visibleCatalog[selectedIndex] : null;

  const selectItem = useCallback((id: string) => {
    setPreferredItemId(id);
    setReviewItemId(null);
    setPreviewEnhancement(0);
    const card = gridContainerRef.current?.querySelector<HTMLElement>(`[data-shop-card-id="${CSS.escape(id)}"]`);
    card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const stepSelection = useCallback(
    (direction: GridNavigationDirection) => {
      const keys = visibleCatalog.map((item) => item.id);
      const cols = catalogGridColumns(typeof window === 'undefined' ? undefined : window.innerWidth);
      const next = stepGridSelection(keys, selectedId, direction, cols);
      if (next && next !== selectedId) selectItem(next);
    },
    [selectItem, selectedId, visibleCatalog],
  );

  useEffect(() => (active ? bindCatalogGridKeyboard(window, stepSelection) : undefined), [active, stepSelection]);

  const toggleWishlist = async (itemId: string) => {
    if (!canPurchase || updatingWishlist) return;
    setUpdatingWishlist(itemId);
    try {
      await setWishlistItem(itemId, !wishlist.has(itemId));
    } finally {
      setUpdatingWishlist(null);
    }
  };

  const categories = useMemo(() => {
    const counts = new Map<CatalogCategory, number>();
    for (const item of filteredCatalog) {
      counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    }
    return [
      { id: 'all' as const, labelVi: 'Tất cả', count: filteredCatalog.length },
      ...CATALOG_CATEGORIES.filter((id) => (counts.get(id) ?? 0) > 0).map((id) => ({
        id,
        labelVi: categoryLabels[id],
        count: counts.get(id) ?? 0,
      })),
    ];
  }, [filteredCatalog, categoryLabels]);

  // Selected item detail metrics
  const selectedQty = selectedItem ? quantityOf(selectedItem.id) : 0;
  const selectedAlreadyOwned = Boolean(selectedItem && !selectedItem.consumable && selectedQty > 0);
  const selectedPurchaseQty = selectedItem?.consumable ? (quantities[selectedItem.id] ?? 1) : 1;
  const selectedInCart = selectedItem ? (cart[selectedItem.id]?.quantity ?? 0) : 0;
  const selectedCanAddToCart = Boolean(
    selectedItem &&
    canPurchase &&
    !purchaseLocked &&
    !selectedAlreadyOwned &&
    (selectedInCart > 0 || cartEntries.length < MAX_SHOP_CART_LINES) &&
    selectedInCart + selectedPurchaseQty <= (selectedItem.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1),
  );
  const selectedTotal = selectedItem ? selectedItem.price * selectedPurchaseQty : 0;
  const selectedRemainingAfterBuy = walletBalance - selectedTotal;
  const selectedCanAfford = walletBalance >= selectedTotal;
  const selectedCanBuy = Boolean(
    selectedItem && canPurchase && !purchaseLocked && !selectedAlreadyOwned && selectedCanAfford && !busyItemId,
  );
  const selectedReviewOpen = Boolean(selectedItem && reviewItemId === selectedItem.id);
  const selectedCanPreviewEnhance = Boolean(
    selectedItem &&
    (selectedItem.deskPlaceable || selectedItem.capabilities.enhance) &&
    !selectedItem.avatarStylePayload,
  );
  const selectedRankMeta = selectedItem ? ITEM_RANK_METADATA[selectedItem.rank] : null;
  const selectedIsSeasonal = Boolean(
    selectedItem && activeSeasonalEvent !== 'normal' && selectedItem.seasonalEventId === activeSeasonalEvent,
  );

  return (
    <div
      ref={containerRef}
      data-testid="shop-master-detail"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto shop-split:grid shop-split:grid-cols-[minmax(0,3fr)_minmax(350px,2fr)] shop-split:overflow-hidden"
    >
      {/* LEFT PANE (~60%): Fast Browsing Catalog */}
      <div
        className={`min-h-0 flex-col bg-office-surface shop-split:flex shop-split:overflow-hidden ${detailOpen ? 'hidden' : 'flex'}`}
      >
        {/* Sticky Top Filter Bar */}
        <div className="shrink-0 space-y-2.5 border-b border-[#e8e1d5] bg-[#fbfaf7] px-4 py-3">
          {/* Category Tabs */}
          <div className="flex flex-wrap items-center gap-1 pb-0.5" role="group" aria-label="Danh mục cửa hàng">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                data-testid={`shop-filter-${cat.id}`}
                aria-pressed={categoryFilter === cat.id}
                className={`inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                  categoryFilter === cat.id
                    ? 'border-[#223042] bg-[#223042] text-white'
                    : 'border-[#dfd7ca] bg-white text-slate-700 hover:bg-[#f2ece2]'
                }`}
              >
                <span>{cat.labelVi}</span>
                <span
                  className={`font-mono-num rounded px-1 text-[10px] ${
                    categoryFilter === cat.id ? 'bg-white/20 text-white' : 'bg-[#f3ede3] text-slate-500'
                  }`}
                >
                  {cat.count}
                </span>
              </button>
            ))}
            {offersPanel && (
              <button
                type="button"
                aria-expanded={showOffers}
                onClick={() => setShowOffers((prev) => !prev)}
                className={`ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                  showOffers
                    ? 'border-[#df7138] bg-[#fff3eb] text-[#b94f1c]'
                    : 'border-[#dfd7ca] bg-white text-slate-700 hover:bg-[#f2ece2]'
                }`}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Ưu đãi
              </button>
            )}
          </div>

          {/* Search + Quick Filters + Sort */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[160px] flex-1">
              <span className="sr-only">Tìm vật phẩm</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Tìm vật phẩm"
                placeholder="Tìm tên, phong cách, bộ sưu tập…"
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                className={`min-h-8 w-full rounded-lg border border-[#d8cfc2] bg-white pr-2.5 pl-8 text-xs text-slate-900 placeholder:text-slate-400 ${FOCUS_RING}`}
              />
            </label>

            {/* Quick Ownership Segmented Filter */}
            <div
              className="inline-flex items-center rounded-lg border border-[#dfd7ca] bg-[#f3ede3] p-0.5"
              role="group"
              aria-label="Lọc sở hữu"
            >
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'unowned', label: 'Chưa có' },
                  { id: 'owned', label: 'Đã có' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={ownership === opt.id}
                  onClick={() => setOwnership(opt.id)}
                  className={`min-h-7 shrink-0 whitespace-nowrap rounded-md px-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                    ownership === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {canPurchase && (
              <button
                type="button"
                aria-pressed={savedOnly}
                onClick={() => setSavedOnly((prev) => !prev)}
                className={`inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  savedOnly
                    ? 'border-amber-400 bg-amber-50 text-amber-900'
                    : 'border-[#d8cfc2] bg-white text-slate-700 hover:bg-[#f2ece2]'
                }`}
              >
                <Star className="h-3.5 w-3.5" fill={savedOnly ? 'currentColor' : 'none'} aria-hidden="true" />
                <span>Đã lưu ({wishlist.size})</span>
              </button>
            )}

            <select
              aria-label="Hạng"
              className={selectInputClass}
              value={rank}
              onChange={(event) => setRank(event.currentTarget.value as CatalogRankFilter)}
            >
              <option value="all">Mọi hạng</option>
              {ITEM_RANKS.map((itemRank) => (
                <option key={itemRank} value={itemRank}>
                  Hạng {itemRank}
                </option>
              ))}
            </select>

            <select
              aria-label="Sắp xếp"
              className={selectInputClass}
              value={sort}
              onChange={(event) => setSort(event.currentTarget.value as CatalogSort)}
            >
              <option value="default">Mặc định</option>
              <option value="name">Tên A–Z</option>
              <option value="rankDesc">Hạng cao</option>
              <option value="priceAsc">Giá thấp</option>
              <option value="priceDesc">Giá cao</option>
            </select>
          </div>

          {/* Compact Result Summary & Refresh Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700 tabular-nums" data-testid="shop-result-count">
                {visibleCatalog.length} vật phẩm
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#c2541f] hover:bg-[#fff1e8] ${FOCUS_RING}`}
                >
                  Xóa bộ lọc
                </button>
              )}
              {!canPurchase && (
                <span className="text-[11px] text-slate-500">· Đăng nhập tài khoản nhân viên để mua sắm.</span>
              )}
            </div>
            <ShopCatalogRefresh refresh={refreshCatalog ? reloadCatalog : undefined} state={catalogReadState} />
          </div>
        </div>

        {/* Independently Scrollable Catalog Grid */}
        <div
          ref={gridContainerRef}
          data-testid="shop-catalog-scroll"
          className="min-h-0 flex-1 space-y-3 p-4 shop-split:overflow-y-auto"
        >
          {showOffers && offersPanel && <div>{offersPanel}</div>}

          {recoveryBlocked && (
            <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              Không thể lưu hoặc đọc trạng thái thanh toán trong trình duyệt này. Hãy kiểm tra Lịch sử trước khi mua
              lại.
            </p>
          )}

          {/* Active Cart / Pending Checkout Recovery Banner */}
          {(cartEntries.length > 0 || pendingCheckout) && (
            <section
              aria-label="Giỏ hàng"
              className="space-y-2 rounded-xl border border-[#dfd5c5] bg-white p-3 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                  <ShoppingBag className="h-3.5 w-3.5 text-[#df7138]" aria-hidden="true" />
                  {pendingCheckout
                    ? 'Thanh toán giỏ hàng đang chờ'
                    : `Giỏ hàng (${cartEntries.length} loại · ${cartTotalUnits} món)`}
                </h3>
                <span className="font-mono-num text-xs font-bold text-amber-800">
                  Tổng:{' '}
                  {(
                    pendingCheckout?.lines.reduce((sum, line) => sum + line.quantity * line.expectedUnitPrice, 0) ??
                    cartTotal
                  ).toLocaleString('vi-VN')}{' '}
                  OC
                </span>
              </div>
              <ul className="space-y-1">
                {pendingCheckout
                  ? pendingCheckout.lines.map((line) => (
                      <li key={line.itemId} className="rounded-lg bg-[#f8f5ef] px-2.5 py-1.5 text-xs text-slate-800">
                        {line.quantity} × {currentItems.get(line.itemId)?.nameVi ?? line.itemId} (
                        {(line.quantity * line.expectedUnitPrice).toLocaleString('vi-VN')} OC)
                      </li>
                    ))
                  : cartEntries.map(({ item, quantity, unavailable, priceChanged }) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#f8f5ef] px-2.5 py-1 text-xs"
                      >
                        <span className="truncate text-slate-800">
                          {quantity} × {item.nameVi}
                          <span className="ml-1.5 text-[11px] text-slate-500">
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
                          className={`min-h-7 shrink-0 rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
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
                <div className="space-y-1.5">
                  <p role="status" className="text-xs text-amber-900">
                    {checkingOut
                      ? 'Đang xác nhận thanh toán…'
                      : 'Chưa xác nhận được thanh toán. Kiểm tra lại giao dịch ban đầu trước khi chỉnh giỏ hoặc mua tiếp.'}
                  </p>
                  <button
                    type="button"
                    disabled={!canPurchase || checkingOut || Boolean(busyItemId)}
                    onClick={() => void checkout()}
                    className={`min-h-8 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white disabled:bg-slate-500 ${FOCUS_RING}`}
                  >
                    {checkingOut ? 'Đang kiểm tra…' : 'Kiểm tra lại giao dịch'}
                  </button>
                </div>
              ) : confirmCart === quoteKey && !cartUnavailable ? (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/75 p-2.5 text-xs text-slate-800">
                  <p className="font-semibold">
                    Xác nhận thanh toán {cartTotalUnits} vật phẩm · Tổng {cartTotal.toLocaleString('vi-VN')} OC
                  </p>
                  <p>
                    Số dư: <strong>{walletBalance.toLocaleString('vi-VN')} OC</strong> · Còn lại:{' '}
                    <strong>{Math.max(0, walletBalance - cartTotal).toLocaleString('vi-VN')} OC</strong>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={purchaseLocked || Boolean(busyItemId) || cartTotal > walletBalance}
                      onClick={() => void checkout()}
                      className={`min-h-8 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-500 ${FOCUS_RING}`}
                    >
                      {checkingOut ? 'Đang thanh toán…' : `Xác nhận trả ${cartTotal.toLocaleString('vi-VN')} OC`}
                    </button>
                    <button
                      type="button"
                      disabled={checkingOut}
                      onClick={() => setConfirmCart(null)}
                      className={controlButtonClass}
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={
                    !canPurchase ||
                    purchaseLocked ||
                    Boolean(busyItemId) ||
                    cartUnavailable ||
                    cartTotal > walletBalance
                  }
                  onClick={() => setConfirmCart(quoteKey)}
                  className={`min-h-8 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-500 ${FOCUS_RING}`}
                >
                  {cartTotal > walletBalance
                    ? `Thiếu ${(cartTotal - walletBalance).toLocaleString('vi-VN')} OC`
                    : `Xem thanh toán (${cartTotal.toLocaleString('vi-VN')} OC)`}
                </button>
              )}
            </section>
          )}

          {/* Empty State */}
          {visibleCatalog.length === 0 && (!refreshCatalog || catalogReadState === 'ready') ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-[#d8cfc2] bg-white p-5 text-sm text-slate-600"
            >
              <span>
                {shopCatalog.length === 0
                  ? 'Hiện không có vật phẩm trong danh mục cửa hàng.'
                  : 'Không tìm thấy vật phẩm phù hợp với bộ lọc hiện tại.'}
              </span>
              {hasActiveFilters && (
                <button type="button" onClick={clearFilters} className={controlButtonClass}>
                  Xóa bộ lọc
                </button>
              )}
            </div>
          ) : (
            /* Compact 3-Column Scannable Item Grid */
            <div
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
              role="listbox"
              aria-label="Danh sách vật phẩm cửa hàng"
            >
              {visibleCatalog.map((item) => {
                const qty = quantityOf(item.id);
                const owned = !item.consumable && qty > 0;
                const equipped = Boolean(equippedItemIds?.has(item.id));
                const inCart = cart[item.id]?.quantity ?? 0;
                const affordable = walletBalance >= item.price;
                const isSelected = selectedItem?.id === item.id;
                const isSeasonal = activeSeasonalEvent !== 'normal' && item.seasonalEventId === activeSeasonalEvent;
                const rankMeta = ITEM_RANK_METADATA[item.rank];

                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    data-shop-card-id={item.id}
                    data-testid={`shop-item-${item.id}`}
                    onClick={(event) => {
                      openDetail(event.currentTarget);
                      selectItem(item.id);
                    }}
                    className={`group relative flex flex-col rounded-xl border p-2.5 text-left transition-all ${FOCUS_RING} ${
                      isSelected
                        ? 'border-[#df7138] bg-[#fff9f4] ring-2 ring-[#df7138]/30 shadow-xs'
                        : isSeasonal
                          ? 'border-rose-200 bg-rose-50/40 hover:border-rose-300 hover:bg-white'
                          : 'border-[#e4ddd0] bg-white hover:border-[#c8bba7] hover:shadow-xs'
                    }`}
                  >
                    {/* Thumbnail Swatch */}
                    <div className="relative flex h-20 w-full items-center justify-center rounded-lg bg-[#f6f2ea]">
                      <ItemVoxelBadge item={item} />
                      {/* Top-Left: Quiet Rank Indicator */}
                      <span
                        className="absolute top-1.5 left-1.5 text-[10px] font-bold leading-none"
                        style={{ color: rankMeta.color }}
                      >
                        {rankMeta.icon} {item.rank}
                      </span>
                      {/* Top-Right: Status Indicator (max 1) */}
                      {equipped ? (
                        <span className="absolute top-1.5 right-1.5 rounded bg-[#223042] px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Đang dùng
                        </span>
                      ) : owned ? (
                        <span className="absolute top-1.5 right-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          Đã có
                        </span>
                      ) : isSeasonal ? (
                        <span className="absolute top-1.5 right-1.5 rounded bg-rose-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Mùa lễ
                        </span>
                      ) : wishlist.has(item.id) ? (
                        <Star
                          className="absolute top-1.5 right-1.5 h-3.5 w-3.5 text-amber-500"
                          fill="currentColor"
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>

                    {/* Concise Name & Price Baseline */}
                    <div className="mt-2 min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900" title={item.nameVi}>
                        {item.nameVi}
                      </p>
                      <div className="mt-0.5 flex items-baseline justify-between gap-1 text-[11px]">
                        <span
                          className={`font-mono-num font-bold ${
                            !owned && canPurchase && !affordable ? 'text-slate-400' : 'text-amber-800'
                          }`}
                        >
                          {item.price.toLocaleString('vi-VN')} OC
                        </span>
                        {inCart > 0 ? (
                          <span className="font-semibold text-[#c2541f]">Giỏ {inCart}</span>
                        ) : qty > 0 && item.consumable ? (
                          <span className="font-medium text-emerald-700">Có {qty}</span>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* RIGHT PANE (~40%): Sticky 3D Preview Stage & Action Dock */}
      <aside
        ref={detailRef}
        tabIndex={-1}
        aria-label="Xem trước 3D và mua hàng"
        data-testid="shop-preview-pane"
        className={`min-w-0 shrink-0 flex-col bg-white shop-split:flex shop-split:min-h-0 shop-split:overflow-hidden shop-split:border-l shop-split:border-[#e8e1d5] ${detailOpen ? 'flex' : 'hidden'}`}
      >
        <div className="px-3.5 pt-3 shop-split:hidden">
          <button
            type="button"
            data-testid="shop-back-to-browse"
            onClick={closeDetail}
            className={`min-h-10 rounded-lg px-3 text-sm font-semibold text-office-ink hover:bg-office-surface ${FOCUS_RING}`}
          >
            Quay lại danh sách và giỏ hàng
          </button>
        </div>
        <div className="min-h-0 shop-split:flex-1 shop-split:overflow-y-auto">
          <div className="shrink-0 p-3.5 pb-2">
            <Suspense
              fallback={
                <div className="grid h-44 place-items-center rounded-xl border border-[#e3dacb] bg-[#f4efe6] text-xs text-slate-600 sm:h-56 shop-split:h-[clamp(9rem,28dvh,18.5rem)]">
                  Đang tải sân khấu 3D…
                </div>
              }
            >
              {active && (
                <VoxelPreviewStage
                  item={selectedItem}
                  enhancementLevel={selectedCanPreviewEnhance ? previewEnhancement : 0}
                  avatarPresetId={avatarPresetId}
                  currentIndex={selectedIndex}
                  totalCount={visibleCatalog.length}
                  onPrev={() => stepSelection('prev')}
                  onNext={() => stepSelection('next')}
                  stageHeightClass="h-44 sm:h-56 shop-split:h-[clamp(9rem,28dvh,18.5rem)]"
                />
              )}
            </Suspense>
          </div>

          {selectedItem && (
            <div className="space-y-2.5 px-4 pt-1 pb-4">
              {/* Title + Wishlist */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-bold leading-snug text-slate-900" data-testid="shop-detail-title">
                    {selectedItem.nameVi}
                  </h3>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                    <span>{categoryLabels[selectedItem.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold" style={{ color: selectedRankMeta?.color }}>
                      {selectedRankMeta?.icon} Hạng {selectedItem.rank}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">Tỉ lệ {selectedItem.scale}×</span>
                    {selectedItem.deskPlaceable && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Đặt bàn</span>
                      </>
                    )}
                    {selectedIsSeasonal && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-rose-700">Sự kiện đang mở</span>
                      </>
                    )}
                  </div>
                </div>
                {canPurchase && (
                  <button
                    type="button"
                    aria-label={`Lưu ${selectedItem.nameVi} vào danh sách mong muốn`}
                    aria-pressed={wishlist.has(selectedItem.id)}
                    disabled={updatingWishlist !== null}
                    onClick={() => void toggleWishlist(selectedItem.id)}
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${FOCUS_RING} ${
                      wishlist.has(selectedItem.id)
                        ? 'border-amber-300 bg-amber-50 text-amber-600'
                        : 'border-[#dfd7ca] bg-white text-slate-500 hover:bg-[#f4efe6] hover:text-slate-800'
                    }`}
                  >
                    <Star
                      className="h-4 w-4"
                      fill={wishlist.has(selectedItem.id) ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>

              <p className="text-xs leading-relaxed text-slate-600">{selectedItem.descriptionVi}</p>

              {/* Enhancement Tier Preview Switcher */}
              {selectedCanPreviewEnhance && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f8f5ef] px-2.5 py-2">
                  <span className="text-[11px] font-semibold text-slate-700">Xem thử nâng cấp</span>
                  <div className="flex items-center gap-1" role="group" aria-label="Bậc nâng cấp xem trước">
                    {ENHANCEMENT_PREVIEW_TIERS.map((tier) => (
                      <button
                        key={tier}
                        type="button"
                        aria-pressed={previewEnhancement === tier}
                        data-testid={`shop-preview-tier-${tier}`}
                        onClick={() => setPreviewEnhancement(tier)}
                        className={`min-h-7 min-w-9 rounded-md border px-2 font-mono-num text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                          previewEnhancement === tier
                            ? 'border-[#223042] bg-[#223042] text-white'
                            : 'border-[#dfd7ca] bg-white text-slate-700 hover:bg-[#efe8dc]'
                        }`}
                      >
                        +{tier}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        {selectedItem ? (
          <div className="shrink-0 space-y-2.5 border-t border-[#ece5d9] px-4 pt-3 pb-4 shop-split:max-h-[40dvh] shop-split:overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-mono-num text-lg font-bold text-amber-800">
                  {selectedTotal.toLocaleString('vi-VN')} OC
                </div>
                <p className="text-[11px] text-slate-500">
                  {selectedAlreadyOwned
                    ? 'Bạn đã sở hữu vật phẩm này'
                    : selectedQty > 0
                      ? `Đang có ${selectedQty} trong kho`
                      : selectedCanAfford
                        ? `Còn lại dự kiến: ${selectedRemainingAfterBuy.toLocaleString('vi-VN')} OC`
                        : `Cần thêm ${(selectedTotal - walletBalance).toLocaleString('vi-VN')} OC`}
                </p>
              </div>

              {selectedItem.consumable && (
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  SL
                  <select
                    aria-label={`Số lượng ${selectedItem.nameVi}`}
                    className={selectInputClass}
                    value={selectedPurchaseQty}
                    disabled={!canPurchase || busyItemId === selectedItem.id || selectedReviewOpen}
                    onChange={(event) => {
                      const value = Number(event.currentTarget.value);
                      setQuantities((previous) => ({ ...previous, [selectedItem.id]: value }));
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
            </div>

            {/* Primary & Secondary Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!selectedCanBuy}
                aria-expanded={selectedReviewOpen}
                data-testid={`buy-item-${selectedItem.id}`}
                onClick={() => {
                  if (!selectedCanBuy || checkoutInFlight.current) return;
                  setReviewItemId(selectedReviewOpen ? null : selectedItem.id);
                }}
                className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-4 text-xs font-bold transition-colors ${FOCUS_RING} ${
                  selectedAlreadyOwned
                    ? 'cursor-default border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : selectedCanBuy
                      ? 'bg-office-action text-white shadow-xs hover:bg-office-action-hover'
                      : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-500'
                }`}
              >
                {selectedAlreadyOwned
                  ? 'Đã sở hữu'
                  : !selectedCanAfford
                    ? 'Thiếu OC'
                    : selectedItem.consumable
                      ? `Mua ngay (+${selectedPurchaseQty})`
                      : 'Mua ngay'}
              </button>

              <button
                type="button"
                disabled={!selectedCanAddToCart}
                aria-label={`Thêm ${selectedItem.nameVi} vào giỏ`}
                onClick={() => {
                  setConfirmCart(null);
                  setCart((previous) => {
                    const current = previous[selectedItem.id]?.quantity ?? 0;
                    if (
                      (!current && Object.keys(previous).length >= MAX_SHOP_CART_LINES) ||
                      current + selectedPurchaseQty > (selectedItem.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1)
                    )
                      return previous;
                    return {
                      ...previous,
                      [selectedItem.id]: { item: selectedItem, quantity: current + selectedPurchaseQty },
                    };
                  });
                }}
                className={`min-h-10 shrink-0 whitespace-nowrap rounded-lg border border-[#d8cfc2] bg-white px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-[#f4efe6] disabled:opacity-45 ${FOCUS_RING}`}
              >
                + Giỏ{selectedInCart > 0 ? ` (${selectedInCart})` : ''}
              </button>

              {buyAsGift && selectedItem.capabilities.gift && (
                <button
                  type="button"
                  disabled={purchaseLocked}
                  onClick={() => buyAsGift(selectedItem.id, selectedPurchaseQty)}
                  title="Mua làm quà tặng đồng nghiệp"
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#d8cfc2] bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-[#f4efe6] disabled:opacity-45 ${FOCUS_RING}`}
                >
                  <Gift className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tặng</span>
                </button>
              )}
            </div>

            {/* Inline Purchase Confirmation */}
            {selectedReviewOpen && (
              <section
                aria-label={`Xác nhận mua ${selectedItem.nameVi}`}
                className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/80 p-2.5 text-xs text-slate-800"
              >
                <p className="font-semibold">
                  Xác nhận mua {selectedPurchaseQty} × {selectedItem.nameVi} · {selectedTotal.toLocaleString('vi-VN')}{' '}
                  OC
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!selectedCanBuy}
                    onClick={() => {
                      if (!selectedCanBuy || checkoutInFlight.current) return;
                      setReviewItemId(null);
                      void handleBuy(selectedItem, selectedPurchaseQty);
                    }}
                    className={`min-h-8 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-500 ${FOCUS_RING}`}
                  >
                    Xác nhận mua
                  </button>
                  <button type="button" onClick={() => setReviewItemId(null)} className={controlButtonClass}>
                    Hủy
                  </button>
                </div>
              </section>
            )}
          </div>
        ) : (
          <p className="py-6 text-center text-xs text-slate-500">Không có vật phẩm nào khớp với bộ lọc hiện tại.</p>
        )}
      </aside>
    </div>
  );
}
