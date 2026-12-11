import { useState } from 'react';
import type { CatalogItem, InventoryEntry } from '../../../kernel/types/inventory';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { discoveredItems, isCollectionAvailable, OFFICE_COLLECTIONS } from '../domain/collectionBook';
import { useCommerceStore } from '../store/useCommerceStore';

export function CollectionBook({
  inventory,
  findItem,
  canClaim,
  findInShop,
  collectionItems,
  activeEvent,
}: {
  inventory: readonly InventoryEntry[];
  findItem: (id: string) => CatalogItem | undefined;
  canClaim: boolean;
  activeEvent: import('../../../kernel/types/activity').SeasonalEventId;
  findInShop: (item: CatalogItem) => void;
  collectionItems: (collectionId: string) => readonly string[];
}) {
  const discoveries = useCommerceStore((state) => state.discoveredCatalogItemIds);
  const claimed = useCommerceStore((state) => state.claimedCollectionIds);
  const claim = useCommerceStore((state) => state.claimCollectionReward);
  const [pending, setPending] = useState<string | null>(null);
  const known = discoveredItems(discoveries, inventory);
  const owned = new Set(inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId));
  const receive = async (id: string) => {
    if (pending || !canClaim) return;
    setPending(id);
    try {
      await claim(id);
    } finally {
      setPending(null);
    }
  };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {OFFICE_COLLECTIONS.map((collection) => {
        const available = isCollectionAvailable(collection, activeEvent);
        const found = collection.itemIds.filter((id) => known.has(id)).length;
        const done = claimed.includes(collection.id);
        const optional = [...new Set([...(collection.optionalIds ?? []), ...collectionItems(collection.id)])].filter(
          (id) => !collection.itemIds.includes(id),
        );
        const percent = Math.round((found * 100) / collection.itemIds.length);
        return (
          <section key={collection.id} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
            <h3 className="font-bold text-slate-900">{collection.nameVi}</h3>
            <p className="text-xs text-slate-600">
              {collection.theme} · {collection.descriptionVi}
            </p>
            <p className="text-sm text-slate-800">
              Đã sưu tầm {found}/{collection.itemIds.length} ({percent}%) · Thưởng {collection.reward} OC
            </p>
            <progress
              className="w-full"
              value={found}
              max={collection.itemIds.length}
              aria-label={`Tiến độ ${collection.nameVi}`}
            />
            <button
              type="button"
              disabled={!canClaim || !available || done || found !== collection.itemIds.length || pending !== null}
              onClick={() => void receive(collection.id)}
              className={`min-h-9 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] disabled:bg-slate-400 ${FOCUS_RING}`}
            >
              {done
                ? 'Đã nhận thưởng'
                : !available
                  ? 'Ngoài thời gian sự kiện'
                  : found !== collection.itemIds.length
                    ? `Còn thiếu ${collection.itemIds.length - found} món`
                    : pending === collection.id
                      ? 'Đang nhận…'
                      : 'Nhận thưởng'}
            </button>
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {[...collection.itemIds, ...optional].map((id) => {
                const item = findItem(id);
                const canFind =
                  item &&
                  item.category !== 'material' &&
                  (!('capabilities' in item) ||
                    (item as import('../../../kernel/types/inventoryAsset').ItemDefinition).capabilities.shop);
                return (
                  <li key={id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-sm">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!known.has(id) && (
                        <span aria-hidden="true" className="inline-block size-3 rounded bg-slate-300" />
                      )}
                      <span className="font-medium text-slate-900">{item?.nameVi ?? id}</span>{' '}
                      {item && <ItemRankBadge rank={item.rank} />}
                    </div>
                    <p className="text-xs text-slate-600">
                      {owned.has(id) ? 'Đang sở hữu' : known.has(id) ? 'Đã từng sở hữu' : 'Còn thiếu'}
                      {optional.includes(id) ? ' · tùy chọn' : ''}
                    </p>
                    {!known.has(id) && canFind && (
                      <button
                        type="button"
                        className={`mt-0.5 text-xs font-semibold text-blue-700 underline hover:text-blue-900 ${FOCUS_RING}`}
                        onClick={() => findInShop(item)}
                      >
                        Tìm trong cửa hàng{collection.availability === 'seasonal-items' ? ' theo mùa' : ''}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
