import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { useEffect, useState, type FormEvent } from 'react';
import {
  MARKET_FEE_PERCENT,
  MARKET_MAX_PRICE,
  quoteMarketQuantity,
  type MarketDecision,
  type MarketSettlementRequest,
} from '../../../kernel/types/marketplace';
import { MAX_SHOP_PURCHASE_QUANTITY, type CatalogCategory, type InventoryEntry } from '../../../kernel/types/inventory';
import { compareItemRanks } from '../../../kernel/types/itemRank';
import type { ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import {
  CatalogBrowseControls,
  normalizeCatalogText,
  type CatalogRankFilter,
  type CatalogSort,
} from '../../../ui/hud/CatalogBrowseControls';
import { useCommerceStore } from '../store/useCommerceStore';

const button = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`;
const primaryButton = `min-h-9 rounded-lg bg-[#223042] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`;
const field = `min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 ${FOCUS_RING}`;
export function MarketplaceTab({
  actorId,
  canManage,
  canBuy,
  refresh,
  catalog,
  inventory,
  inventoryAssets,
  protectedIds,
  walletBalance,
  businessNow,
  categoryLabels,
  reservations,
  initialSelection,
}: {
  actorId?: string;
  canManage: boolean;
  canBuy: boolean;
  refresh: () => Promise<void>;
  catalog: readonly ItemDefinition[];
  inventory: readonly InventoryEntry[];
  inventoryAssets: readonly InventoryAsset[];
  protectedIds: readonly string[];
  walletBalance: number;
  businessNow: () => number;
  categoryLabels: Record<CatalogCategory, string>;
  reservations: ReadonlyMap<string, number>;
  initialSelection?: string;
}) {
  const fee = useCommerceStore((state) => state.commercePolicy.marketFeePercent);
  const listings = useCommerceStore((state) => state.marketListings);
  const list = useCommerceStore((state) => state.listMarketItem);
  const settle = useCommerceStore((state) => state.settleMarketItem);
  const [selection, setSelection] = useState(initialSelection ?? '');
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState(20);
  const [partial, setPartial] = useState(false);
  const [query, setQuery] = useState('');
  const [rank, setRank] = useState<CatalogRankFilter>('all');
  const [sort, setSort] = useState<CatalogSort>('default');
  const [category, setCategory] = useState<CatalogCategory | 'all'>('all');
  const [maxPrice, setMaxPrice] = useState('');
  const [mine, setMine] = useState(false);
  const [creating, setCreating] = useState(Boolean(initialSelection));
  const [confirm, setConfirm] = useState<{ id: string; revision?: number } | null>(null);
  const [buyQuantity, setBuyQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void refresh().catch(() => setError('Không thể làm mới chợ.'));
  }, [refresh]);

  const owned = (id: string) => inventory.find((entry) => entry.itemId === id)?.quantity ?? 0;
  const instances = inventoryAssets.filter(
    (asset) =>
      asset.kind === 'instance' &&
      !protectedIds.includes(asset.itemId) &&
      !reservations.has(asset.assetId) &&
      catalog.some((item) => item.id === asset.itemId && item.capabilities.trade),
  );
  const instance = selection.startsWith('instance:')
    ? instances.find((asset) => asset.assetId === selection.slice(9))
    : undefined;
  const itemId = instance?.itemId ?? (selection.startsWith('stack:') ? selection.slice(6) : '');
  const maxQuantity = instance ? 1 : Math.min(MAX_SHOP_PURCHASE_QUANTITY, owned(itemId));
  const options = catalog.filter(
    (item) => item.consumable && item.capabilities.trade && owned(item.id) > 0 && !protectedIds.includes(item.id),
  );
  const items = new Map(catalog.map((item) => [item.id, item]));
  const hasFilters = Boolean(query.trim() || rank !== 'all' || category !== 'all' || maxPrice || mine);
  const resetFilters = () => {
    setQuery('');
    setRank('all');
    setSort('default');
    setCategory('all');
    setMaxPrice('');
    setMine(false);
  };
  const visible = listings
    .filter((entry) => {
      const item = items.get(entry.itemId);
      return (
        (mine ? entry.sellerId === actorId : entry.status === 'open') &&
        (rank === 'all' || item?.rank === rank) &&
        (category === 'all' || item?.category === category) &&
        (!maxPrice || entry.price <= Number(maxPrice)) &&
        normalizeCatalogText(`${entry.itemName} ${entry.sellerName} ${entry.itemId}`).includes(
          normalizeCatalogText(query),
        )
      );
    })
    .sort((a, b) => {
      if (sort === 'priceAsc') return a.price - b.price;
      if (sort === 'priceDesc') return b.price - a.price;
      if (sort === 'rankDesc')
        return compareItemRanks(items.get(b.itemId)?.rank ?? 'D', items.get(a.itemId)?.rank ?? 'D');
      if (sort === 'name') return a.itemName.localeCompare(b.itemName, 'vi');
      return b.createdAt - a.createdAt;
    });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (
      busy ||
      !canManage ||
      !itemId ||
      (!instance && !options.some((item) => item.id === itemId)) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > maxQuantity ||
      !Number.isSafeInteger(price) ||
      price < 1 ||
      price > MARKET_MAX_PRICE
    )
      return;
    setBusy(true);
    try {
      if (
        await list({
          itemId,
          quantity,
          price,
          ...(partial && !instance && quantity >= 2 ? { partial: true } : {}),
          ...(instance ? { instance: { assetId: instance.assetId, expectedLevel: instance.enhancement } } : {}),
        })
      ) {
        setSelection('');
        setQuantity(1);
        setPartial(false);
        setMine(true);
        setCreating(false);
      }
    } finally {
      setBusy(false);
    }
  };
  const act = async (id: string, decision: MarketDecision, purchase?: MarketSettlementRequest['purchase']) => {
    if (busy || !canManage || (decision === 'buy' && !canBuy)) return;
    setBusy(true);
    try {
      if (await settle(id, decision, purchase)) setConfirm(null);
      else if (decision === 'buy') await refresh().catch(() => setError('Không thể làm mới chợ.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Khu vực chợ" className="flex flex-wrap gap-2">
        <button
          type="button"
          className={!creating && !mine ? primaryButton : button}
          aria-pressed={!creating && !mine}
          onClick={() => {
            setCreating(false);
            setMine(false);
          }}
        >
          Duyệt tin
        </button>
        <button
          type="button"
          className={!creating && mine ? primaryButton : button}
          aria-pressed={!creating && mine}
          onClick={() => {
            setCreating(false);
            setMine(true);
          }}
        >
          Tin của tôi
        </button>
        {canManage && (
          <button
            type="button"
            className={creating ? primaryButton : button}
            aria-pressed={creating}
            onClick={() => setCreating(true)}
          >
            Đăng tin
          </button>
        )}
      </div>
      <div hidden={creating} className="space-y-3">
        <CatalogBrowseControls
          query={query}
          setQuery={setQuery}
          rank={rank}
          setRank={setRank}
          sort={sort}
          setSort={setSort}
          withPrice
        />
        <header className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-700">
            Danh mục
            <select
              className={`mt-1 ${field}`}
              value={category}
              onChange={(event) => setCategory(event.target.value as CatalogCategory | 'all')}
            >
              <option value="all">Tất cả</option>
              {Object.entries(categoryLabels).map(([id, label]) => (
                <option value={id} key={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-700">
            Giá tối đa (OC)
            <input
              className={`mt-1 w-32 ${field}`}
              type="number"
              min={1}
              max={MARKET_MAX_PRICE}
              placeholder="Không giới hạn"
              value={maxPrice}
              onChange={(event) => setMaxPrice(event.target.value)}
            />
          </label>
          <button
            className={button}
            type="button"
            onClick={() => {
              setError('');
              void refresh().catch(() => setError('Không thể làm mới chợ.'));
            }}
          >
            Làm mới
          </button>
        </header>
        {error && (
          <p role="status" className="text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}
        {!visible.length && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600"
          >
            <span>Không có tin đăng phù hợp.</span>
            {hasFilters && (
              <button type="button" className={button} onClick={resetFilters}>
                Xóa bộ lọc
              </button>
            )}
          </div>
        )}
        <ul className="grid gap-3 md:grid-cols-2">
          {visible.map((listing) => {
            const item = items.get(listing.itemId);
            const expired = businessNow() >= listing.expiresAt;
            const own = listing.sellerId === actorId;
            const reviewing = confirm?.id === listing.id && confirm.revision === listing.partial?.revision;
            const lowestPrice = quoteMarketQuantity(listing, listing.partial ? 1 : listing.quantity) ?? listing.price;
            const quote = quoteMarketQuantity(listing, listing.partial ? buyQuantity : listing.quantity);
            return (
              <li key={listing.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  {listing.quantity} × {listing.itemName}
                  {listing.enhancement != null ? ` +${listing.enhancement}` : ''}{' '}
                  {item && <ItemRankBadge rank={item.rank} />}
                </p>
                <p className="text-xs text-slate-700">
                  {listing.sellerName} · <span className="font-bold text-slate-900">{listing.price} OC</span>{' '}
                  {listing.partial ? 'cho số lượng còn lại' : 'cả lô'} · phí người bán{' '}
                  {listing.feePercent ?? MARKET_FEE_PERCENT}%
                </p>
                <details className="text-xs text-slate-600">
                  <summary className="cursor-pointer font-medium text-slate-700">Chi tiết tin đăng</summary>
                  <p className="mt-1">{item?.descriptionVi}</p>
                  {listing.partial && (
                    <p>
                      Số lượng ban đầu {listing.partial.originalQuantity} · Giá ban đầu {listing.partial.originalPrice}{' '}
                      OC
                    </p>
                  )}
                  <p>Hết hạn {new Date(listing.expiresAt).toLocaleString('vi-VN')}</p>
                </details>
                <p className="text-xs font-medium text-slate-600">
                  {listing.status === 'sold'
                    ? 'Đã bán'
                    : listing.status === 'cancelled'
                      ? 'Đã hủy'
                      : listing.status === 'expired'
                        ? 'Đã hoàn vật phẩm'
                        : expired
                          ? 'Đã quá hạn'
                          : 'Đang mở'}
                </p>
                {listing.status === 'open' &&
                  canManage &&
                  (own ? (
                    <button
                      className={button}
                      type="button"
                      disabled={busy}
                      onClick={() => void act(listing.id, expired ? 'reclaim-expired' : 'cancel')}
                    >
                      {expired ? 'Thu hồi tin quá hạn' : 'Hủy và lấy lại vật phẩm'}
                    </button>
                  ) : (
                    canBuy &&
                    !expired &&
                    (reviewing ? (
                      <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                        {listing.partial && (
                          <label className="block font-semibold text-slate-700">
                            Số lượng mua
                            <input
                              type="number"
                              className={`mt-1 ${field}`}
                              min={1}
                              max={listing.quantity}
                              value={buyQuantity}
                              onChange={(event) => setBuyQuantity(Number(event.target.value))}
                            />
                          </label>
                        )}
                        {quote !== null && (
                          <p className="text-slate-700">
                            Ví hiện có: <span className="font-semibold">{walletBalance} OC</span> · Còn lại dự kiến:{' '}
                            <span className="font-semibold">{Math.max(0, walletBalance - quote)} OC</span>
                          </p>
                        )}
                        <div className="flex flex-wrap gap-2">
                          <button
                            className={primaryButton}
                            type="button"
                            disabled={busy || quote === null || walletBalance < quote}
                            onClick={() =>
                              void act(
                                listing.id,
                                'buy',
                                listing.partial
                                  ? { quantity: buyQuantity, revision: listing.partial.revision }
                                  : undefined,
                              )
                            }
                          >
                            {quote === null ? 'Số lượng không hợp lệ' : `Xác nhận trả ${quote} OC`}
                          </button>
                          <button type="button" className={button} disabled={busy} onClick={() => setConfirm(null)}>
                            Hủy
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={primaryButton}
                        disabled={busy || walletBalance < lowestPrice}
                        onClick={() => {
                          setConfirm({ id: listing.id, revision: listing.partial?.revision });
                          setBuyQuantity(1);
                        }}
                      >
                        {walletBalance < lowestPrice
                          ? 'Thiếu OC'
                          : listing.partial
                            ? 'Chọn số lượng mua'
                            : 'Mua lô này'}
                      </button>
                    ))
                  ))}
              </li>
            );
          })}
        </ul>
      </div>
      {error && creating && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      {canManage && creating && (
        <form
          onSubmit={(event) => void submit(event)}
          className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5"
        >
          <h3 className="text-sm font-bold text-slate-900">Đăng bán vật phẩm</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-xs font-semibold text-slate-700">
              Vật phẩm
              <select
                className={`mt-1 ${field}`}
                value={selection}
                onChange={(event) => {
                  setSelection(event.target.value);
                  setQuantity(1);
                  setPartial(false);
                }}
              >
                <option value="">Chọn vật phẩm trong kho</option>
                <optgroup label="Vật phẩm tiêu hao">
                  {options.map((item) => (
                    <option key={item.id} value={`stack:${item.id}`}>
                      {item.nameVi}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Vật phẩm theo bản thể">
                  {instances.map((asset) => (
                    <option key={asset.assetId} value={`instance:${asset.assetId}`}>
                      {catalog.find((item) => item.id === asset.itemId)?.nameVi} +{asset.enhancement} ·{' '}
                      {asset.assetId.slice(-8)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Số lượng
              <input
                className={`mt-1 ${field}`}
                type="number"
                min={1}
                max={Math.max(1, maxQuantity)}
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
              />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Giá cả lô (OC)
              <input
                className={`mt-1 ${field}`}
                type="number"
                min={1}
                max={MARKET_MAX_PRICE}
                value={price}
                onChange={(event) => setPrice(Number(event.target.value))}
              />
            </label>
          </div>
          {!instance && quantity >= 2 && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={partial}
                onChange={(event) => setPartial(event.target.checked)}
              />{' '}
              Cho phép mua lẻ
            </label>
          )}
          <p className="text-xs text-slate-600">
            Phí {fee}% cố định khi đăng. Nếu bán được, bạn nhận {Math.max(0, price - Math.floor((price * fee) / 100))}{' '}
            OC.
          </p>
          <button
            className={primaryButton}
            type="submit"
            disabled={busy || !itemId || quantity > maxQuantity || (partial && quantity >= 2 && price < quantity)}
          >
            Xác nhận đăng bán
          </button>
        </form>
      )}
    </div>
  );
}
