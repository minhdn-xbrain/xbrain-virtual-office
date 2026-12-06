import { ITEM_RANKS, ITEM_RANK_METADATA, compareItemRanks, type ItemRank } from '../../kernel/types/itemRank';
import type { CatalogItem } from '../../kernel/types/inventory';

export type CatalogSort = 'default' | 'name' | 'priceAsc' | 'priceDesc' | 'rankDesc';
export type CatalogRankFilter = 'all' | ItemRank;

export function normalizeCatalogText(value: string): string {
  return value
    .toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/g, 'd')
    .trim();
}

export function matchesCatalogText(item: CatalogItem, query: string): boolean {
  const words = normalizeCatalogText(query).split(/\s+/).filter(Boolean);
  const searchable = normalizeCatalogText(
    [
      item.nameVi,
      item.descriptionVi,
      item.nameEn,
      item.descriptionEn,
      item.edition,
      item.id,
      ...(item.tags ?? []),
    ].join(' '),
  );
  return words.every((word) => searchable.includes(word));
}

export function compareCatalogItems(a: CatalogItem, b: CatalogItem, sort: CatalogSort): number {
  switch (sort) {
    case 'name':
      return a.nameVi.localeCompare(b.nameVi, 'vi');
    case 'priceAsc':
      return a.price - b.price;
    case 'priceDesc':
      return b.price - a.price;
    case 'rankDesc':
      return compareItemRanks(b.rank, a.rank);
    default:
      return 0;
  }
}

export function CatalogBrowseControls({
  query,
  setQuery,
  rank,
  setRank,
  sort,
  setSort,
  withPrice = false,
}: {
  query: string;
  setQuery: (value: string) => void;
  rank: CatalogRankFilter;
  setRank: (value: CatalogRankFilter) => void;
  sort: CatalogSort;
  setSort: (value: CatalogSort) => void;
  withPrice?: boolean;
}) {
  const inputClass =
    'min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700';
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="text-xs font-semibold">
        Tìm vật phẩm
        <input
          className={inputClass}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </label>
      <label className="text-xs font-semibold">
        Hạng
        <select
          className={inputClass}
          value={rank}
          onChange={(event) => setRank(event.currentTarget.value as CatalogRankFilter)}
        >
          <option value="all">Tất cả</option>
          {ITEM_RANKS.map((itemRank) => (
            <option key={itemRank} value={itemRank}>
              {itemRank} · {ITEM_RANK_METADATA[itemRank].nameVi}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-semibold">
        Sắp xếp
        <select
          className={inputClass}
          value={sort}
          onChange={(event) => setSort(event.currentTarget.value as CatalogSort)}
        >
          <option value="default">Mặc định</option>
          <option value="name">Theo tên</option>
          <option value="rankDesc">Hạng cao trước</option>
          {withPrice && <option value="priceAsc">Giá thấp trước</option>}
          {withPrice && <option value="priceDesc">Giá cao trước</option>}
        </select>
      </label>
    </div>
  );
}
