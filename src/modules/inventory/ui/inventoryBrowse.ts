import { CATALOG_CATEGORIES, type CatalogCategory, type CatalogItem } from '../../../kernel/types/inventory';
import {
  compareCatalogItems,
  matchesCatalogText,
  type CatalogRankFilter,
  type CatalogSort,
} from '../../../ui/hud/CatalogBrowseControls';
import { CATALOG_CATEGORY_ORDER } from '../domain/itemCatalog';

export const INVENTORY_PAGE_SIZE = 80;

export interface InventoryBrowse {
  category: CatalogCategory | 'all';
  query: string;
  rank: CatalogRankFilter;
  sort: CatalogSort;
  favoritesOnly: boolean;
  limit: number;
}

export const DEFAULT_INVENTORY_BROWSE: InventoryBrowse = {
  category: 'all',
  query: '',
  rank: 'all',
  sort: 'default',
  favoritesOnly: false,
  limit: INVENTORY_PAGE_SIZE,
};

export function updateInventoryFilters(previous: InventoryBrowse, patch: Partial<Omit<InventoryBrowse, 'limit'>>) {
  return { ...previous, ...patch, limit: INVENTORY_PAGE_SIZE };
}

export function inventoryCategoryOptions(tiles: readonly { item: Pick<CatalogItem, 'category'> }[]) {
  const present = new Set(tiles.map(({ item }) => item.category));
  return [...new Set([...CATALOG_CATEGORY_ORDER, ...CATALOG_CATEGORIES])].filter((category) => present.has(category));
}

export function filterInventoryTiles<T extends { item: CatalogItem }>(
  tiles: readonly T[],
  browse: InventoryBrowse,
  favoriteIds: readonly string[],
): T[] {
  const favorites = new Set(favoriteIds);
  return tiles
    .filter(
      ({ item }) =>
        (browse.category === 'all' || item.category === browse.category) &&
        (!browse.favoritesOnly || favorites.has(item.id)) &&
        (browse.rank === 'all' || item.rank === browse.rank) &&
        matchesCatalogText(item, browse.query),
    )
    .sort((a, b) => compareCatalogItems(a.item, b.item, browse.sort));
}

/** The existing snapshot refresh may resolve without a read when the session is no longer active. */
export function refreshOwnedInventory(
  actorId: string,
  readSession: () => { id: string } | null,
  refreshOfficeSession: () => Promise<void>,
): Promise<void> {
  const ownSession = readSession();
  if (!ownSession || ownSession.id !== actorId) throw new Error('Inventory session is not active.');
  return refreshOfficeSession().then(() => {
    if (readSession() !== ownSession) throw new Error('Inventory session changed during refresh.');
  });
}
