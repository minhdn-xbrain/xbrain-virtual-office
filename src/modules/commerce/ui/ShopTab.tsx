import type { ComponentType } from 'react';
import type { SeasonalEventId } from '../../../kernel/types/activity';
import type { CatalogCategory, CatalogItem } from '../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

interface ShopTabProps {
  categoryFilter: 'all' | CatalogCategory;
  setCategoryFilter: (category: 'all' | CatalogCategory) => void;
  walletBalance: number;
  filteredCatalog: readonly CatalogItem[];
  quantityOf: (itemId: string) => number;
  activeSeasonalEvent: SeasonalEventId;
  busyItemId: string | null;
  handleBuy: (item: CatalogItem) => Promise<void>;
  ItemVoxelBadge: ComponentType<{ item: CatalogItem }>;
  categoryLabels: Record<CatalogCategory, string>;
}

export function ShopTab({
  categoryFilter, setCategoryFilter, walletBalance, filteredCatalog, quantityOf,
  activeSeasonalEvent, busyItemId, handleBuy, ItemVoxelBadge, categoryLabels,
}: ShopTabProps) {
  const categories = [
    { id: 'all', labelVi: 'Tất cả' },
    ...(['desk_decor', 'pets', 'pet_accessory', 'avatar_style', 'gift', 'seasonal'] as const)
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

      {/* Catalog Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filteredCatalog.map((item) => {
          const qty = quantityOf(item.id);
          const alreadyOwned = !item.consumable && qty > 0;
          const canAfford = walletBalance >= item.price;
          const isFeaturedSeasonal =
            activeSeasonalEvent !== 'normal' &&
            item.seasonalEventId === activeSeasonalEvent;

          const buyTitle = alreadyOwned
            ? 'Bạn đã sở hữu vật phẩm này'
            : !canAfford
              ? `Không đủ OC (cần thêm ${item.price - walletBalance} OC)`
              : `Mua ${item.nameVi} với giá ${item.price} OC`;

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

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                <span className="text-xs font-bold text-amber-800">
                  {item.price} OC
                  {qty > 0 && (
                    <span className="ml-1.5 text-[11px] font-semibold text-emerald-700">
                      (Có {qty})
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  disabled={alreadyOwned || !canAfford || busyItemId === item.id}
                  onClick={() => void handleBuy(item)}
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
                        ? 'Mua (+1)'
                        : 'Mua ngay'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
