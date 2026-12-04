import { lazy, Suspense, useState, type ComponentType } from 'react';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { CatalogBrowseControls, compareCatalogItems, matchesCatalogText, type CatalogRankFilter, type CatalogSort } from '../../../ui/hud/CatalogBrowseControls';
import type { SeasonalEventId } from '../../../kernel/types/activity';
import { CATALOG_CATEGORIES, MAX_SHOP_CART_LINES, MAX_SHOP_PURCHASE_QUANTITY, type CatalogCategory, type CatalogItem, type QuotedShopCartLine } from '../../../kernel/types/inventory';
import type { ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

const ItemModelPreview = lazy(() => import('../../../ui/shared/ItemModelPreview'));

interface ShopTabProps {
  initialQuery?: string;
  categoryFilter: 'all' | CatalogCategory;
  setCategoryFilter: (category: 'all' | CatalogCategory) => void;
  walletBalance: number;
  canPurchase: boolean;
  filteredCatalog: readonly ItemDefinition[];
  avatarPresetId: string;
  buyAsGift?: (itemId: string, quantity: number) => void;
  quantityOf: (itemId: string) => number;
  activeSeasonalEvent: SeasonalEventId;
  busyItemId: string | null;
  handleBuy: (item: CatalogItem, quantity: number) => Promise<void>;
  purchaseCart: (lines: QuotedShopCartLine[]) => Promise<boolean>;
  wishlistItemIds: readonly string[];
  setWishlistItem: (itemId: string, saved: boolean) => Promise<void>;
  ItemVoxelBadge: ComponentType<{ item: CatalogItem }>;
  categoryLabels: Record<CatalogCategory, string>;
}

export function ShopTab({
  categoryFilter, setCategoryFilter, walletBalance, canPurchase, filteredCatalog, quantityOf, initialQuery = '',
  activeSeasonalEvent, busyItemId, handleBuy, purchaseCart, ItemVoxelBadge, categoryLabels, wishlistItemIds, setWishlistItem, avatarPresetId, buyAsGift,
}: ShopTabProps) {
  const [query, setQuery] = useState(initialQuery);
  const [rank, setRank] = useState<CatalogRankFilter>('all');
  const [sort, setSort] = useState<CatalogSort>('default');
  const [cart, setCart] = useState<Record<string, { item: CatalogItem; quantity: number }>>({});
  const [checkingOut, setCheckingOut] = useState(false);
  const [reviewItemId, setReviewItemId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const cartEntries = Object.values(cart);
  const cartTotal = cartEntries.reduce((total, line) => total + line.item.price * line.quantity, 0);
  const checkout = async () => {
    if (!canPurchase || checkingOut || busyItemId || !cartEntries.length || cartTotal > walletBalance) return;
    setCheckingOut(true);
    try {
      const ok = await purchaseCart(cartEntries.map(({ item, quantity }) => ({ itemId: item.id, quantity, expectedUnitPrice: item.price })));
      if (ok) setCart({});
    } finally {
      setCheckingOut(false);
    }
  };
  const [savedOnly, setSavedOnly] = useState(false);
  const [updatingWishlist, setUpdatingWishlist] = useState<string | null>(null);
  const wishlist = new Set(wishlistItemIds);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [ownership, setOwnership] = useState<'all' | 'owned' | 'unowned'>('all');
  const visibleCatalog = filteredCatalog
    .filter((item) => (categoryFilter === 'all' || item.category === categoryFilter) &&
      (rank === 'all' || item.rank === rank) && matchesCatalogText(item, query))
    .filter((item) => !savedOnly || wishlist.has(item.id))
    .filter((item) => ownership === 'all' || (quantityOf(item.id) > 0) === (ownership === 'owned'))
    .sort((a, b) => compareCatalogItems(a, b, sort));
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
    ...CATALOG_CATEGORIES.filter((id) => filteredCatalog.some((item) => item.category === id))
      .map((id) => ({ id, labelVi: categoryLabels[id] })),
  ] satisfies Array<{ id: 'all' | CatalogCategory; labelVi: string }>;
  return (
    <div className="space-y-4">
      {/* Category Filter Strip */}
      <div className="flex flex-wrap gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter(cat.id)}
            data-testid={`shop-filter-${cat.id}`}
            className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
              categoryFilter === cat.id
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {cat.labelVi}
          </button>
        ))}
      </div>

      <CatalogBrowseControls query={query} setQuery={setQuery} rank={rank} setRank={setRank} sort={sort} setSort={setSort} withPrice />
      <label className="inline-flex items-center gap-2 text-xs font-semibold">
        Sở hữu
        <select className="min-h-9 rounded-lg border border-slate-300 bg-white px-2"
          value={ownership} onChange={(event) => setOwnership(event.currentTarget.value as typeof ownership)}>
          <option value="all">Tất cả</option>
          <option value="owned">Đã sở hữu</option>
          <option value="unowned">Chưa sở hữu</option>
        </select>
      </label>
      {canPurchase ? (
        <label className="ml-3 inline-flex min-h-9 items-center gap-2 text-xs font-semibold">
          <input type="checkbox" checked={savedOnly} onChange={(event) => setSavedOnly(event.currentTarget.checked)} />
          Danh sách mong muốn riêng tư ({wishlist.size})
        </label>
      ) : <p className="text-xs text-slate-600">Đăng nhập với tài khoản nhân viên có quyền mua để sử dụng cửa hàng.</p>}
      {visibleCatalog.length === 0 && <p role="status" className="text-sm text-slate-600">Không tìm thấy vật phẩm phù hợp.</p>}
      {cartEntries.length > 0 && (
        <section aria-label="Giỏ hàng" className="space-y-2 rounded-xl border border-slate-300 p-3">
          <h3 className="font-semibold">Giỏ hàng ({cartEntries.length})</h3>
          <ul className="space-y-1">
            {cartEntries.map(({ item, quantity }) => (
              <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{quantity} × {item.nameVi}</span>
                <button type="button" disabled={checkingOut} aria-label={`Bỏ ${item.nameVi} khỏi giỏ`}
                  onClick={() => setCart((previous) => {
                    const next = { ...previous };
                    delete next[item.id];
                    return next;
                  })}
                  className={`min-h-8 rounded border border-slate-300 px-2 ${FOCUS_RING}`}>Bỏ</button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={checkingOut || Boolean(busyItemId) || cartTotal > walletBalance}
            onClick={() => void checkout()}
            className={`min-h-9 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white disabled:bg-slate-500 ${FOCUS_RING}`}>
            {checkingOut ? 'Đang thanh toán…' : cartTotal > walletBalance ? `Thiếu ${cartTotal - walletBalance} OC` : `Thanh toán ${cartTotal} OC`}
          </button>
        </section>
      )}
      {/* Catalog Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visibleCatalog.map((item) => {
          const qty = quantityOf(item.id);
          const alreadyOwned = !item.consumable && qty > 0;
          const quantity = item.consumable ? quantities[item.id] ?? 1 : 1;
          const inCart = cart[item.id]?.quantity ?? 0;
          const canAddToCart = canPurchase && !checkingOut && !alreadyOwned && (inCart > 0 || cartEntries.length < MAX_SHOP_CART_LINES) &&
            inCart + quantity <= (item.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1);
          const reviewOpen = reviewItemId === item.id;
          const total = item.price * quantity;
          const canAfford = walletBalance >= total;
          const isFeaturedSeasonal =
            activeSeasonalEvent !== 'normal' &&
            item.seasonalEventId === activeSeasonalEvent;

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
                isFeaturedSeasonal
                  ? 'border-rose-300 bg-rose-50/50'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-start gap-3">
                <ItemVoxelBadge item={item} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="truncate text-sm font-bold text-slate-900">
                      {item.nameVi}
                    </h3>
                    <ItemRankBadge rank={item.rank} />
                    {canPurchase && <button type="button" aria-label={`Lưu ${item.nameVi} vào danh sách mong muốn`}
                      aria-pressed={wishlist.has(item.id)} disabled={updatingWishlist !== null}
                      onClick={() => void toggleWishlist(item.id)}
                      className={`ml-auto min-h-8 min-w-8 rounded border border-slate-300 text-base text-slate-800 ${FOCUS_RING}`}>
                      <span aria-hidden="true">{wishlist.has(item.id) ? '★' : '☆'}</span>
                    </button>}
                    {isFeaturedSeasonal && (
                      <span className="shrink-0 rounded bg-rose-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Mùa lễ
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                    {item.descriptionVi}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                <span className="text-xs font-bold text-amber-800">
                  {total} OC
                  {qty > 0 && (
                    <span className="ml-1.5 text-[11px] font-semibold text-emerald-700">
                      (Có {qty})
                    </span>
                  )}
                </span>
                <button type="button" aria-expanded={previewId === item.id} aria-label={`Xem mô hình ${item.nameVi}`}
                  onClick={() => setPreviewId(previewId === item.id ? null : item.id)}
                  className={`min-h-9 rounded-lg border border-slate-300 px-2 text-xs ${FOCUS_RING}`}>
                  {previewId === item.id ? 'Đóng mô hình' : 'Xem mô hình'}
                </button>
                {buyAsGift && item.capabilities.gift && <button type="button" onClick={() => buyAsGift(item.id, quantity)}
                  className={`min-h-9 rounded-lg border border-slate-300 px-2 text-xs ${FOCUS_RING}`}>Mua làm quà</button>}
                {item.consumable && (
                  <label className="inline-flex items-center gap-1 text-xs">
                    SL
                    <select aria-label={`Số lượng ${item.nameVi}`} className="min-h-[34px] rounded border border-slate-300 bg-white px-1"
                      value={quantity} disabled={!canPurchase || busyItemId === item.id || reviewOpen}
                      onChange={(event) => {
                        const value = Number(event.currentTarget.value);
                        setQuantities((previous) => ({ ...previous, [item.id]: value }));
                      }}>
                      {Array.from({ length: MAX_SHOP_PURCHASE_QUANTITY }, (_, index) => (
                        <option key={index + 1} value={index + 1}>{index + 1}</option>
                      ))}
                    </select>
                  </label>
                )}
                <button type="button" disabled={!canAddToCart}
                  onClick={() => setCart((previous) => {
                    const current = previous[item.id]?.quantity ?? 0;
                    if ((!current && Object.keys(previous).length >= MAX_SHOP_CART_LINES) ||
                        current + quantity > (item.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1)) return previous;
                    return { ...previous, [item.id]: { item, quantity: current + quantity } };
                  })}
                  aria-label={`Thêm ${item.nameVi} vào giỏ`}
                  className={`min-h-[34px] rounded border border-slate-300 px-2 text-xs disabled:opacity-50 ${FOCUS_RING}`}>
                  + Giỏ{inCart > 0 ? ` (${inCart})` : ''}
                </button>
                <button
                  type="button"
                  disabled={!canPurchase || checkingOut || alreadyOwned || !canAfford || Boolean(busyItemId)}
                  aria-expanded={reviewOpen}
                  onClick={() => setReviewItemId(reviewOpen ? null : item.id)}
                  data-testid={`buy-item-${item.id}`}
                  title={buyTitle}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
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
              {previewId === item.id && <Suspense fallback={<p role="status" className="text-xs">Đang tải mô hình…</p>}>
                <ItemModelPreview key={item.id} item={item} avatarPresetId={avatarPresetId} />
              </Suspense>}
              {reviewOpen && (
                <section aria-label={`Xác nhận mua ${item.nameVi}`} className="mt-2 space-y-2 rounded-lg bg-slate-50 p-2">
                  <p className="text-xs font-semibold">{quantity} × {item.nameVi} · Tổng {total} OC</p>
                  <div className="flex gap-2">
                    <button type="button" disabled={!canPurchase || !canAfford || alreadyOwned || checkingOut || Boolean(busyItemId)}
                      onClick={() => {
                        setReviewItemId(null);
                        void handleBuy(item, quantity);
                      }}
                      className={`min-h-8 rounded bg-slate-900 px-2 text-xs text-white disabled:bg-slate-500 ${FOCUS_RING}`}>Xác nhận mua</button>
                    <button type="button" onClick={() => setReviewItemId(null)}
                      className={`min-h-8 rounded border border-slate-300 px-2 text-xs ${FOCUS_RING}`}>Hủy</button>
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
