import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Gift,
  Lock,
  MoreHorizontal,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Store,
  Trash2,
  UserRound,
} from 'lucide-react';
import {
  MAX_INVENTORY_QUICKBAR,
  type CatalogCategory,
  type CatalogItem,
  type EquippedPetLoadout,
  type InventoryEntry,
} from '../../../kernel/types/inventory';
import type { AvatarCosmetics, AvatarCosmeticSlot } from '../../../kernel/types/customization';
import type { InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { ITEM_RANKS, ITEM_RANK_METADATA } from '../../../kernel/types/itemRank';
import type { CatalogRankFilter, CatalogSort } from '../../../ui/hud/CatalogBrowseControls';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { PortalMenu, type PortalMenuItem } from '../../../ui/shared/PortalMenu';
import {
  ENHANCEMENT_PREVIEW_TIERS,
  isEditableEventTarget,
  resolveSelectedKey,
  stepGridSelection,
  type GridNavigationDirection,
} from '../../../ui/shared/catalogPreviewNavigation';
import {
  formatEnhancementBadge,
  formatStackCount,
  isItemCurrentlyEquipped,
  resolveDropActionState,
  resolvePrimaryItemAction,
  type InventoryPrimaryAction,
} from '../domain/inventoryViewModel';
import { CATALOG_CATEGORY_LABELS_VI, getItemDefinition } from '../domain/itemCatalog';
import { useInventoryStore } from '../store/useInventoryStore';
import { AssetProgressionControls } from './AssetProgressionControls';
import { ItemVoxelBadge } from './PetManagerTab';
import {
  DEFAULT_INVENTORY_BROWSE,
  filterInventoryTiles,
  INVENTORY_PAGE_SIZE,
  inventoryCategoryOptions,
  type InventoryBrowse,
  updateInventoryFilters,
} from './inventoryBrowse';

const VoxelPreviewStage = lazy(() => import('../../../ui/shared/VoxelPreviewStage'));

interface InventoryTabProps {
  ownedItems: Array<{ entry: InventoryEntry; item: ItemDefinition }>;
  avatarPresetId?: string;
  refreshInventory?: () => Promise<void>;
  equippedPet: EquippedPetLoadout | null;
  walletBalance: number;
  usedQuantity: (itemId: string) => number;
  avatarCosmetics: AvatarCosmetics;
  character: ReactNode;
  openShop: () => void;
  openGifts: (itemId: string, asset?: InventoryAsset) => void;
  openMarket: (itemId: string, asset?: InventoryAsset) => void;
  dropItem?: (item: CatalogItem, asset?: InventoryAsset) => Promise<void>;
  droppingItemId?: string | null;
  openDeskEditor: () => void;
  handleEquipAvatarStyle: (item: CatalogItem, slot: AvatarCosmeticSlot) => Promise<void>;
  handleSelectPetFromInventory: (item: CatalogItem, assetId?: string) => Promise<void>;
  handleSelectPetAccessory: (accessoryId: string | null, assetId?: string) => Promise<void>;
}

const controlButtonClass = `inline-flex min-h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d8cfc2] bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-[#f4efe6] disabled:opacity-45 ${FOCUS_RING}`;
const selectInputClass = `min-h-8 rounded-lg border border-[#d8cfc2] bg-white px-2 text-xs font-medium text-slate-800 ${FOCUS_RING}`;
const microIconBtn = `inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`;
const dragType = 'application/x-office-item';

export function InventoryTab({
  ownedItems,
  avatarPresetId = 'minh',
  refreshInventory,
  equippedPet,
  walletBalance,
  usedQuantity,
  avatarCosmetics,
  character,
  openShop,
  openDeskEditor,
  openGifts,
  openMarket,
  handleEquipAvatarStyle,
  handleSelectPetFromInventory,
  handleSelectPetAccessory,
  dropItem,
  droppingItemId,
}: InventoryTabProps) {
  const {
    inventoryAssets,
    reservations,
    protectedCatalogItemIds,
    favoriteCatalogItemIds,
    catalogRevisions,
    quickbarItemIds,
    selectedItemId,
    setItemProtection,
    setInventoryFavorite,
    setQuickbar,
  } = useInventoryStore();

  const [preferredSlotKey, setPreferredSlotKey] = useState<string | null>(null);
  const [browse, setBrowse] = useState(DEFAULT_INVENTORY_BROWSE);
  const [usageFilter, setUsageFilter] = useState<'all' | 'equipped' | 'unused'>('all');
  const [showLoadout, setShowLoadout] = useState(false);
  const [previewEnhancementOverride, setPreviewEnhancementOverride] = useState<number | null>(null);
  const [confirmingDrop, setConfirmingDrop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState<'ready' | 'loading' | 'error'>('ready');
  const refreshOperation = useRef<object | undefined>(undefined);
  const gridContainerRef = useRef<HTMLDivElement>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const detailRef = useRef<HTMLElement>(null);
  const cancelLongPress = () => clearTimeout(longPress.current);

  useEffect(
    () => () => {
      clearTimeout(longPress.current);
      refreshOperation.current = undefined;
    },
    [],
  );

  async function refresh() {
    if (!refreshInventory || refreshOperation.current) return;
    const operation = {};
    refreshOperation.current = operation;
    try {
      const pending = refreshInventory();
      setRefreshStatus('loading');
      await pending;
      if (refreshOperation.current === operation) setRefreshStatus('ready');
    } catch {
      if (refreshOperation.current === operation) setRefreshStatus('error');
    } finally {
      if (refreshOperation.current === operation) refreshOperation.current = undefined;
    }
  }

  function changeFilters(patch: Partial<Omit<InventoryBrowse, 'limit'>>) {
    setBrowse((previous) => updateInventoryFilters(previous, patch));
  }

  const tiles = useMemo(
    () =>
      ownedItems.flatMap(({ item, entry }) => {
        const instances = inventoryAssets.filter((asset) => asset.itemId === item.id && asset.kind === 'instance');
        const stack = entry.quantity - instances.length;
        return [
          ...instances.map((asset) => ({
            key: asset.assetId,
            item: getItemDefinition(item.id, catalogRevisions, asset.definitionVersion) ?? item,
            quantity: 1,
            reserved: reservations.get(asset.assetId) ?? 0,
            asset,
          })),
          ...(stack > 0
            ? [
                {
                  key: item.id,
                  item,
                  quantity: stack,
                  reserved: Math.max(
                    0,
                    usedQuantity(item.id) -
                      instances.reduce((count, asset) => count + (reservations.get(asset.assetId) ?? 0), 0),
                  ),
                  asset: undefined as InventoryAsset | undefined,
                },
              ]
            : []),
        ];
      }),
    [catalogRevisions, inventoryAssets, ownedItems, reservations, usedQuantity],
  );

  const categories = useMemo(() => {
    const list = inventoryCategoryOptions(tiles);
    if (browse.category !== 'all' && !list.includes(browse.category)) list.push(browse.category);
    return list;
  }, [browse.category, tiles]);

  const grid = useMemo(() => {
    const base = filterInventoryTiles(tiles, browse, favoriteCatalogItemIds);
    if (usageFilter === 'all') return base;
    return base.filter((tile) => {
      const active = tile.reserved > 0 || isItemCurrentlyEquipped(tile.item, avatarCosmetics, equippedPet, tile.asset);
      return usageFilter === 'equipped' ? active : !active;
    });
  }, [avatarCosmetics, browse, equippedPet, favoriteCatalogItemIds, tiles, usageFilter]);

  const visibleTiles = useMemo(() => grid.slice(0, browse.limit), [browse.limit, grid]);

  // Auto-select: follow preferred click -> store selectedItemId -> first visible item
  const fallbackHotbarKey = useMemo(() => {
    if (!selectedItemId) return null;
    return visibleTiles.find((tile) => tile.item.id === selectedItemId)?.key ?? null;
  }, [selectedItemId, visibleTiles]);

  const resolvedKey = resolveSelectedKey(visibleTiles, preferredSlotKey ?? fallbackHotbarKey);
  const selectedIndex = resolvedKey ? visibleTiles.findIndex((tile) => tile.key === resolvedKey) : -1;
  const selection = selectedIndex >= 0 ? visibleTiles[selectedIndex] : undefined;
  const item = selection?.item;

  useEffect(() => {
    setConfirmingDrop(false);
    setPreviewEnhancementOverride(null);
  }, [selection?.key]);

  const select = useCallback((key: string, id: string) => {
    setPreferredSlotKey(key);
    useInventoryStore.setState({ selectedItemId: id });
    const card = gridContainerRef.current?.querySelector<HTMLElement>(`[data-inv-card-key="${CSS.escape(key)}"]`);
    card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const stepSelection = useCallback(
    (direction: GridNavigationDirection) => {
      const keys = visibleTiles.map((tile) => tile.key);
      const cols =
        typeof window !== 'undefined' && window.innerWidth >= 1280
          ? 3
          : typeof window !== 'undefined' && window.innerWidth >= 640
            ? 3
            : 2;
      const nextKey = stepGridSelection(keys, resolvedKey, direction, cols);
      if (nextKey && nextKey !== resolvedKey) {
        const match = visibleTiles.find((tile) => tile.key === nextKey);
        if (match) select(match.key, match.item.id);
      }
    },
    [resolvedKey, select, visibleTiles],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isEditableEventTarget(event.target)) return;
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        stepSelection('next');
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        stepSelection('prev');
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        stepSelection('down');
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        stepSelection('up');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stepSelection]);

  const isProtected = Boolean(item && protectedCatalogItemIds.includes(item.id));
  const isFavorite = Boolean(item && favoriteCatalogItemIds.includes(item.id));
  const isPinned = Boolean(item && quickbarItemIds.includes(item.id));

  const equipment = [
    ['Áo', avatarCosmetics.shirt],
    ['Kính', avatarCosmetics.glasses],
    ['Tai nghe', avatarCosmetics.headphones],
    ['Thú cưng', equippedPet?.petId],
    ['Phụ kiện', equippedPet?.accessoryId],
  ] as const;

  const equippedSlotCount = equipment.filter(([, id]) => Boolean(id)).length;

  async function saveBar(ids: string[]) {
    if (busy) return;
    setBusy(true);
    try {
      await setQuickbar(ids);
    } finally {
      setBusy(false);
    }
  }

  function placePinned(id: string, index: number) {
    if (!ownedItems.some(({ item: owned }) => owned.id === id) || index >= MAX_INVENTORY_QUICKBAR) return;
    const next = [...quickbarItemIds];
    const from = next.indexOf(id);
    if (from >= 0) {
      next.splice(from, 1);
      next.splice(index, 0, id);
    } else if (index < next.length) next[index] = id;
    else next.push(id);
    void saveBar(next);
  }

  function executePrimaryAction(action: InventoryPrimaryAction, target: ItemDefinition, asset?: InventoryAsset) {
    switch (action.kind) {
      case 'equip_cosmetic':
      case 'unequip_cosmetic':
        if (action.slot) void handleEquipAvatarStyle(target, action.slot);
        return;
      case 'equip_pet':
        void handleSelectPetFromInventory(target, asset?.assetId);
        return;
      case 'unequip_pet':
        void useInventoryStore.getState().equipPet(null);
        return;
      case 'equip_pet_accessory':
        void handleSelectPetAccessory(target.id, asset?.assetId);
        return;
      case 'unequip_pet_accessory':
        void handleSelectPetAccessory(null, undefined);
        return;
      case 'place_desk':
        openDeskEditor();
        return;
      case 'gift':
        openGifts(target.id, asset);
        return;
      default:
        detailRef.current?.focus();
    }
  }

  function useSelected(target: ItemDefinition, asset?: InventoryAsset) {
    const ownedEntry = ownedItems.find(({ item: listed }) => listed.id === target.id);
    const action = resolvePrimaryItemAction({
      item: target,
      asset,
      ownedQuantity: ownedEntry?.entry.quantity ?? 1,
      usedCount: usedQuantity(target.id),
      reserved: asset ? (reservations.get(asset.assetId) ?? 0) : usedQuantity(target.id),
      isProtected: protectedCatalogItemIds.includes(target.id),
      avatarCosmetics,
      equippedPet,
      canDrop: Boolean(dropItem),
    });
    if (!action.disabled && action.kind !== 'none' && action.kind !== 'consume_info') {
      executePrimaryAction(action, target, asset);
    } else {
      detailRef.current?.focus();
    }
  }

  const hasActiveFilters =
    browse.category !== 'all' ||
    browse.query !== '' ||
    browse.rank !== 'all' ||
    browse.sort !== 'default' ||
    browse.favoritesOnly ||
    usageFilter !== 'all';

  const ownedQuantityForSelected = item
    ? (ownedItems.find(({ item: listed }) => listed.id === item.id)?.entry.quantity ?? selection?.quantity ?? 0)
    : 0;

  const actionCtx =
    item && selection
      ? {
          item,
          asset: selection.asset,
          ownedQuantity: ownedQuantityForSelected,
          usedCount: usedQuantity(item.id),
          reserved: selection.reserved,
          isProtected,
          avatarCosmetics,
          equippedPet,
          canDrop: Boolean(dropItem),
        }
      : null;

  const primaryAction = actionCtx ? resolvePrimaryItemAction(actionCtx) : null;
  const dropState = actionCtx ? resolveDropActionState(actionCtx) : null;
  const rankMeta = item ? ITEM_RANK_METADATA[item.rank] : null;
  const enhancementBadge = item && selection ? formatEnhancementBadge(selection.asset, item) : null;
  const stackDisplay = selection ? formatStackCount(selection.quantity, selection.asset?.kind === 'instance') : null;
  const actualEnhancement = selection?.asset?.enhancement ?? 0;
  const displayedEnhancement = previewEnhancementOverride ?? actualEnhancement;
  const canPreviewEnhance = Boolean(
    item && (item.deskPlaceable || item.capabilities.enhance) && !item.avatarStylePayload,
  );

  const overflowItems: PortalMenuItem[] = [];
  if (item && selection && primaryAction) {
    const giftBlocked = isProtected
      ? 'Bỏ bảo vệ trước khi tặng.'
      : selection.reserved > 0
        ? 'Đang sử dụng. Gỡ ra trước khi tặng.'
        : undefined;
    const marketBlocked = isProtected
      ? 'Bỏ bảo vệ trước khi đăng lên Chợ.'
      : selection.reserved > 0
        ? 'Đang sử dụng. Gỡ ra trước khi đăng bán.'
        : undefined;

    if (item.capabilities.gift && primaryAction.kind !== 'gift') {
      overflowItems.push({
        id: 'gift',
        label: 'Tặng đồng nghiệp',
        icon: <Gift className="h-3.5 w-3.5" />,
        disabled: Boolean(giftBlocked),
        title: giftBlocked ?? 'Gửi vật phẩm này làm quà tặng',
        testId: 'item-overflow-gift',
        onSelect: () => openGifts(item.id, selection.asset),
      });
    }
    if (item.capabilities.trade) {
      overflowItems.push({
        id: 'market',
        label: 'Đăng lên Chợ',
        icon: <Store className="h-3.5 w-3.5" />,
        disabled: Boolean(marketBlocked),
        title: marketBlocked ?? 'Đăng bán vật phẩm trên Chợ văn phòng',
        testId: 'item-overflow-market',
        onSelect: () => openMarket(item.id, selection.asset),
      });
    }
    if (dropState?.visible) {
      overflowItems.push({
        id: 'drop',
        label: 'Thả xuống',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        destructive: true,
        disabled: dropState.disabled || Boolean(droppingItemId),
        title: dropState.disabledReasonVi ?? 'Thả vật phẩm xuống sàn văn phòng',
        testId: 'item-overflow-drop',
        onSelect: () => setConfirmingDrop(true),
      });
    }
  }

  return (
    <div
      data-testid="inventory-master-detail"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(350px,2fr)] lg:overflow-hidden"
    >
      {/* LEFT PANE (~60%): Fast Browsing Owned Catalog + Quickbar */}
      <div className="order-2 flex min-h-0 flex-col bg-[#fbfaf7] lg:order-1 lg:overflow-hidden">
        {/* Sticky Top Filter Bar */}
        <div className="shrink-0 space-y-2.5 border-b border-[#e8e1d5] bg-[#fbfaf7] px-4 py-3">
          {/* Category Tabs + Loadout Drawer Toggle */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Danh mục kho đồ">
            <button
              type="button"
              onClick={() => changeFilters({ category: 'all' })}
              data-testid="inventory-filter-all"
              className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                browse.category === 'all'
                  ? 'border-[#223042] bg-[#223042] text-white'
                  : 'border-[#dfd7ca] bg-white text-slate-700 hover:bg-[#f2ece2]'
              }`}
            >
              Tất cả
            </button>
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => changeFilters({ category })}
                data-testid={`inventory-filter-${category}`}
                className={`min-h-8 shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                  browse.category === category
                    ? 'border-[#223042] bg-[#223042] text-white'
                    : 'border-[#dfd7ca] bg-white text-slate-700 hover:bg-[#f2ece2]'
                }`}
              >
                {CATALOG_CATEGORY_LABELS_VI[category]}
              </button>
            ))}
            <button
              type="button"
              aria-expanded={showLoadout}
              onClick={() => setShowLoadout((prev) => !prev)}
              className={`ml-auto inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                showLoadout
                  ? 'border-[#df7138] bg-[#fff3eb] text-[#b94f1c]'
                  : 'border-[#dfd7ca] bg-white text-slate-700 hover:bg-[#f2ece2]'
              }`}
            >
              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Trang bị ({equippedSlotCount}/5)</span>
            </button>
          </div>

          {/* Search + Status Quick Filters + Sort */}
          <div className="flex flex-wrap items-center gap-1.5">
            <label className="relative min-w-[128px] flex-1">
              <span className="sr-only">Tìm vật phẩm</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Tìm vật phẩm"
                placeholder="Tìm trong kho…"
                value={browse.query}
                onChange={(event) => changeFilters({ query: event.currentTarget.value })}
                className={`min-h-8 w-full rounded-lg border border-[#d8cfc2] bg-white pr-2 pl-8 text-xs text-slate-900 placeholder:text-slate-400 ${FOCUS_RING}`}
              />
            </label>

            <div
              className="inline-flex shrink-0 items-center rounded-lg border border-[#dfd7ca] bg-[#f3ede3] p-0.5"
              role="group"
              aria-label="Trạng thái sử dụng"
            >
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'equipped', label: 'Đang dùng' },
                  { id: 'unused', label: 'Chưa dùng' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={usageFilter === opt.id}
                  onClick={() => setUsageFilter(opt.id)}
                  className={`min-h-7 shrink-0 whitespace-nowrap rounded-md px-1.5 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                    usageFilter === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-pressed={browse.favoritesOnly}
              onClick={() => changeFilters({ favoritesOnly: !browse.favoritesOnly })}
              className={`inline-flex min-h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                browse.favoritesOnly
                  ? 'border-amber-400 bg-amber-50 text-amber-900'
                  : 'border-[#d8cfc2] bg-white text-slate-700 hover:bg-[#f2ece2]'
              }`}
            >
              <Star className="h-3 w-3" fill={browse.favoritesOnly ? 'currentColor' : 'none'} aria-hidden="true" />
              <span>Yêu thích</span>
            </button>

            <select
              aria-label="Hạng"
              className={selectInputClass}
              value={browse.rank}
              onChange={(event) => changeFilters({ rank: event.currentTarget.value as CatalogRankFilter })}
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
              value={browse.sort}
              onChange={(event) => changeFilters({ sort: event.currentTarget.value as CatalogSort })}
            >
              <option value="default">Mặc định</option>
              <option value="name">Tên A–Z</option>
              <option value="rankDesc">Hạng cao</option>
            </select>
          </div>

          {/* Result Count + Refresh Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-700 tabular-nums" data-testid="inventory-result-count">
                {grid.length} vật phẩm
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    changeFilters(DEFAULT_INVENTORY_BROWSE);
                    setUsageFilter('all');
                  }}
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-[#c2541f] hover:bg-[#fff1e8] ${FOCUS_RING}`}
                >
                  Xóa bộ lọc kho đồ
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {refreshInventory ? (
                <button
                  type="button"
                  aria-disabled={refreshStatus === 'loading'}
                  className={`${controlButtonClass} aria-disabled:opacity-50`}
                  onClick={refresh}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${refreshStatus === 'loading' ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {refreshStatus === 'error' ? 'Thử tải lại kho đồ' : 'Tải lại kho đồ'}
                </button>
              ) : (
                <p className="text-[11px] text-slate-500">
                  Đang hiển thị kho đồ hiện có. Không thể tải lại thủ công trong phiên này.
                </p>
              )}
              {refreshInventory && refreshStatus === 'loading' && (
                <p role="status" className="text-[11px] font-medium text-slate-600">
                  Đang tải lại kho đồ…
                </p>
              )}
              {refreshInventory && refreshStatus === 'error' && (
                <p role="alert" className="text-[11px] font-medium text-rose-700">
                  Không thể tải lại kho đồ. Đang dùng dữ liệu tải thành công gần nhất.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Independently Scrollable Owned Items Grid */}
        <div
          ref={gridContainerRef}
          data-testid="inventory-catalog-scroll"
          className="min-h-0 flex-1 space-y-3 p-4 lg:overflow-y-auto"
        >
          {/* Optional Collapsible Loadout & Equipped Summary */}
          {showLoadout && (
            <section
              aria-label="Trang bị và bộ trang phục"
              className="grid gap-3 rounded-xl border border-[#e3dacb] bg-white p-3 sm:grid-cols-[auto_minmax(0,1fr)]"
            >
              <div className="flex flex-col items-center gap-2">{character}</div>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900">Đang trang bị</h3>
                  <button type="button" onClick={openShop} className={controlButtonClass}>
                    Mở Cửa hàng
                  </button>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {equipment.map(([label, id]) => {
                    const equipped = id ? getItemDefinition(id, catalogRevisions) : null;
                    const matchingTile = id ? tiles.find((tile) => tile.item.id === id) : undefined;
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={!matchingTile}
                        onClick={() => matchingTile && select(matchingTile.key, matchingTile.item.id)}
                        title={equipped ? equipped.nameVi : `${label} (trống)`}
                        className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border p-1 text-center text-[10px] transition-colors ${FOCUS_RING} ${
                          equipped
                            ? 'border-[#dfd7ca] bg-[#fbfaf7] text-slate-800 hover:border-[#df7138]'
                            : 'border-dashed border-slate-200 bg-slate-50 text-slate-400'
                        }`}
                      >
                        {equipped && <ItemVoxelBadge item={equipped} compact />}
                        <span className="truncate font-medium">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Owned Item Cards Grid */}
          {visibleTiles.length > 0 ? (
            <div
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
              aria-label="Ô vật phẩm"
              aria-busy={refreshStatus === 'loading'}
            >
              {visibleTiles.map(({ key, item: entry, quantity, reserved, asset }) => {
                const favorite = favoriteCatalogItemIds.includes(entry.id);
                const protect = protectedCatalogItemIds.includes(entry.id);
                const isSelected = selection?.key === key;
                const equippedNow = reserved > 0 || isItemCurrentlyEquipped(entry, avatarCosmetics, equippedPet, asset);
                const tileRankMeta = ITEM_RANK_METADATA[entry.rank];
                const stackInfo = formatStackCount(quantity, asset?.kind === 'instance');

                return (
                  <button
                    key={key}
                    type="button"
                    draggable
                    data-inv-card-key={key}
                    data-testid={`inventory-item-${entry.id}`}
                    title={`${entry.nameVi} · ${stackInfo.fullText}${equippedNow ? ' · Đang dùng' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => select(key, entry.id)}
                    onDoubleClick={() => useSelected(entry, asset)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      select(key, entry.id);
                      detailRef.current?.focus();
                    }}
                    onPointerDown={(event) => {
                      if (event.pointerType === 'touch')
                        longPress.current = setTimeout(() => {
                          select(key, entry.id);
                          detailRef.current?.focus();
                        }, 450);
                    }}
                    onPointerUp={cancelLongPress}
                    onPointerLeave={cancelLongPress}
                    onPointerCancel={cancelLongPress}
                    onDragStart={(event) => event.dataTransfer.setData(dragType, entry.id)}
                    className={`group relative flex flex-col rounded-xl border p-2.5 text-left transition-all ${FOCUS_RING} ${
                      isSelected
                        ? 'border-[#df7138] bg-[#fff9f4] ring-2 ring-[#df7138]/30 shadow-xs'
                        : 'border-[#e4ddd0] bg-white hover:border-[#c8bba7] hover:shadow-xs'
                    }`}
                  >
                    {/* Thumbnail Swatch */}
                    <div className="relative flex h-20 w-full items-center justify-center rounded-lg bg-[#f6f2ea]">
                      <ItemVoxelBadge item={entry} />
                      <span
                        className="absolute top-1.5 left-1.5 text-[10px] font-bold leading-none"
                        style={{ color: tileRankMeta.color }}
                      >
                        {tileRankMeta.icon} {entry.rank}
                      </span>
                      {equippedNow ? (
                        <span className="absolute top-1.5 right-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          Đang dùng
                        </span>
                      ) : asset && asset.enhancement > 0 ? (
                        <span className="absolute top-1.5 right-1.5 rounded bg-[#223042] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-white">
                          +{asset.enhancement}
                        </span>
                      ) : null}
                      {(favorite || protect) && (
                        <span className="absolute right-1.5 bottom-1.5 flex items-center gap-0.5 text-amber-600">
                          {favorite && <Star className="h-3 w-3" fill="currentColor" aria-hidden="true" />}
                          {protect && <Lock className="h-3 w-3 text-slate-600" aria-hidden="true" />}
                        </span>
                      )}
                    </div>

                    {/* Concise Name & Quantity Baseline */}
                    <div className="mt-2 min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900" title={entry.nameVi}>
                        {entry.nameVi}
                      </p>
                      <div className="mt-0.5 flex items-baseline justify-between gap-1 text-[11px] text-slate-500">
                        <span className="truncate">{CATALOG_CATEGORY_LABELS_VI[entry.category]}</span>
                        <span className="shrink-0 font-mono-num font-semibold text-slate-700">
                          {stackInfo.badgeText ?? (asset?.enhancement ? `+${asset.enhancement}` : '×1')}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            refreshStatus === 'ready' && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#d8cfc2] bg-white p-5 text-sm text-slate-600">
                <span>
                  {ownedItems.length === 0
                    ? 'Kho đồ của bạn hiện đang trống.'
                    : 'Không có vật phẩm phù hợp với bộ lọc hiện tại.'}
                </span>
                {ownedItems.length === 0 ? (
                  <button
                    type="button"
                    onClick={openShop}
                    className={`min-h-8 rounded-lg bg-[#df7138] px-3 text-xs font-semibold text-white hover:bg-[#c85f2c] ${FOCUS_RING}`}
                  >
                    Mở Cửa hàng
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      changeFilters(DEFAULT_INVENTORY_BROWSE);
                      setUsageFilter('all');
                    }}
                    className={controlButtonClass}
                  >
                    Xóa bộ lọc kho đồ
                  </button>
                )}
              </div>
            )
          )}

          {grid.length > browse.limit && (
            <button
              type="button"
              className={controlButtonClass}
              onClick={() => setBrowse((previous) => ({ ...previous, limit: previous.limit + INVENTORY_PAGE_SIZE }))}
            >
              Xem thêm ({grid.length - browse.limit} vật phẩm)
            </button>
          )}
        </div>

        {/* Compact Quickbar Strip pinned at Bottom of Left Pane */}
        <div aria-label="Chỉnh sửa thanh nhanh" className="shrink-0 border-t border-[#e8e1d5] bg-white px-4 py-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold text-slate-700">Thanh nhanh (kéo thả hoặc nhấn ô để ghim)</h3>
            <span className="font-mono-num text-[11px] text-slate-500">
              {quickbarItemIds.length}/{MAX_INVENTORY_QUICKBAR}
            </span>
          </div>
          <div className="grid grid-cols-8 gap-1.5">
            {Array.from({ length: MAX_INVENTORY_QUICKBAR }, (_, index) => {
              const id = quickbarItemIds[index];
              const pinned = id && getItemDefinition(id, catalogRevisions);
              return (
                <div
                  key={index}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    placePinned(event.dataTransfer.getData(dragType), index);
                  }}
                  className="relative"
                >
                  <button
                    type="button"
                    draggable={Boolean(id)}
                    disabled={busy}
                    aria-label={`Ô ${index + 1} · ${pinned ? pinned.nameVi : 'trống'}`}
                    onDragStart={(event) => event.dataTransfer.setData(dragType, id ?? '')}
                    onClick={() => {
                      if (item && item.id !== id) placePinned(item.id, index);
                      else if (id) {
                        const match = tiles.find((tile) => tile.item.id === id);
                        if (match) select(match.key, match.item.id);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (!id) return;
                      if (event.key === 'Delete' || event.key === 'Backspace') {
                        event.preventDefault();
                        void saveBar(quickbarItemIds.filter((entry) => entry !== id));
                      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                        event.preventDefault();
                        placePinned(id, Math.max(0, index + (event.key === 'ArrowLeft' ? -1 : 1)));
                      }
                    }}
                    className={`grid h-11 w-full place-items-center overflow-hidden rounded-lg border bg-[#fbfaf7] text-xs font-medium text-slate-400 transition-colors hover:border-[#df7138] ${FOCUS_RING} ${
                      pinned ? 'border-[#d8cfc2] bg-white' : 'border-dashed border-[#ded7cb]'
                    }`}
                  >
                    {pinned ? <ItemVoxelBadge item={pinned} compact /> : index + 1}
                  </button>
                  {pinned && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Bỏ ghim ${pinned.nameVi}`}
                      onClick={() => void saveBar(quickbarItemIds.filter((entry) => entry !== id))}
                      className="absolute -top-1 -right-1 grid h-4 w-4 place-items-center rounded-full border border-slate-200 bg-white text-[10px] leading-none text-slate-600 shadow-xs hover:bg-rose-50 hover:text-rose-700"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* RIGHT PANE (~40%): Sticky 3D Preview Stage & Action Dock */}
      <aside
        ref={detailRef}
        tabIndex={-1}
        aria-label="Xem trước 3D và thao tác vật phẩm"
        data-testid="inventory-preview-pane"
        className="order-1 flex shrink-0 flex-col border-b border-[#e8e1d5] bg-white lg:order-2 lg:min-h-0 lg:overflow-hidden lg:border-b-0 lg:border-l"
      >
        {/* Top (~55%): Persistent Shared 3D Turntable Stage */}
        <div className="shrink-0 p-3.5 pb-2">
          <Suspense
            fallback={
              <div className="grid h-52 place-items-center rounded-xl border border-[#e3dacb] bg-[#f4efe6] text-xs text-slate-600 lg:h-[296px]">
                Đang tải sân khấu 3D…
              </div>
            }
          >
            <VoxelPreviewStage
              item={item ?? null}
              enhancementLevel={canPreviewEnhance ? displayedEnhancement : 0}
              avatarPresetId={avatarPresetId}
              currentIndex={selectedIndex}
              totalCount={visibleTiles.length}
              onPrev={() => stepSelection('prev')}
              onNext={() => stepSelection('next')}
              stageHeightClass="h-44 sm:h-56 lg:h-[296px]"
            />
          </Suspense>
        </div>

        {/* Bottom (~45%): Selected Item Inspector & Action Dock */}
        <div className="flex min-h-0 flex-1 flex-col justify-between gap-3 px-4 pt-1 pb-4 lg:overflow-y-auto">
          {item && selection && primaryAction ? (
            <>
              <div className="space-y-2.5">
                {/* Title + Top-Right Micro-Actions */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3
                        className="truncate text-base font-bold leading-snug text-slate-900"
                        data-testid="detail-item-name"
                      >
                        {item.nameVi}
                      </h3>
                      {enhancementBadge && (
                        <span
                          data-testid="detail-enhancement-badge"
                          className="inline-flex shrink-0 items-center rounded bg-[#223042] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-white"
                        >
                          {enhancementBadge}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                      <span>{CATALOG_CATEGORY_LABELS_VI[item.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold" style={{ color: rankMeta?.color }}>
                        {rankMeta?.icon} Hạng {item.rank}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">Sở hữu: {stackDisplay?.fullText}</span>
                      {selection.reserved > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-emerald-700">Đang dùng ({selection.reserved})</span>
                        </>
                      )}
                      {isProtected && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-amber-800">Đã bảo vệ</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Compact Icon Actions */}
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={isFavorite ? 'Bỏ yêu thích' : 'Thêm vào yêu thích'}
                      aria-pressed={isFavorite}
                      title={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
                      data-testid="detail-favorite-btn"
                      onClick={() => void setInventoryFavorite([item.id], !isFavorite)}
                      className={`${microIconBtn} ${
                        isFavorite
                          ? 'border-amber-300 bg-amber-50 text-amber-600'
                          : 'border-[#dfd7ca] bg-white text-slate-500 hover:bg-[#f4efe6] hover:text-slate-800'
                      }`}
                    >
                      <Star className="h-3.5 w-3.5" fill={isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      aria-label={isProtected ? 'Bỏ bảo vệ vật phẩm' : 'Bảo vệ vật phẩm'}
                      aria-pressed={isProtected}
                      title={isProtected ? 'Đang bảo vệ · Nhấn để bỏ bảo vệ' : 'Bảo vệ vật phẩm'}
                      data-testid="detail-protect-btn"
                      onClick={() => void setItemProtection(item.id, !isProtected)}
                      className={`${microIconBtn} ${
                        isProtected
                          ? 'border-amber-400 bg-amber-50 text-amber-800'
                          : 'border-[#dfd7ca] bg-white text-slate-500 hover:bg-[#f4efe6] hover:text-slate-800'
                      }`}
                    >
                      {isProtected ? (
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={busy || (!isPinned && quickbarItemIds.length >= MAX_INVENTORY_QUICKBAR)}
                      aria-label={isPinned ? 'Bỏ ghim khỏi thanh nhanh' : 'Ghim vào thanh nhanh'}
                      aria-pressed={isPinned}
                      title={isPinned ? 'Bỏ ghim khỏi thanh nhanh' : 'Ghim vào thanh nhanh'}
                      data-testid="detail-pin-btn"
                      onClick={() =>
                        void saveBar(
                          isPinned ? quickbarItemIds.filter((id) => id !== item.id) : [...quickbarItemIds, item.id],
                        )
                      }
                      className={`${microIconBtn} ${
                        isPinned
                          ? 'border-[#df7138] bg-[#fff1e8] text-[#c2541f]'
                          : 'border-[#dfd7ca] bg-white text-slate-500 hover:bg-[#f4efe6] hover:text-slate-800'
                      }`}
                    >
                      {isPinned ? (
                        <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>

                    {overflowItems.length > 0 && (
                      <PortalMenu
                        triggerLabel="Thao tác khác cho vật phẩm"
                        triggerTitle="Tặng, đăng lên Chợ hoặc thả xuống"
                        triggerTestId="detail-overflow-btn"
                        menuLabel="Thao tác mở rộng vật phẩm"
                        menuTestId="detail-overflow-menu"
                        align="right"
                        items={overflowItems}
                        triggerClassName={`${microIconBtn} border-[#dfd7ca] bg-white text-slate-600 hover:bg-[#f4efe6] hover:text-slate-900`}
                        triggerContent={<MoreHorizontal className="h-4 w-4" aria-hidden="true" />}
                      />
                    )}
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-600">{item.descriptionVi}</p>

                {/* Enhancement Tier Preview Switcher */}
                {canPreviewEnhance && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#f8f5ef] px-2.5 py-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700">
                      <Sparkles className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      Xem thử bậc nâng cấp
                    </span>
                    <div className="flex items-center gap-1" role="group" aria-label="Bậc nâng cấp xem trước">
                      {ENHANCEMENT_PREVIEW_TIERS.map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          aria-pressed={displayedEnhancement === tier}
                          data-testid={`inventory-preview-tier-${tier}`}
                          onClick={() => setPreviewEnhancementOverride(tier === actualEnhancement ? null : tier)}
                          className={`min-h-7 min-w-9 rounded-md border px-2 font-mono-num text-[11px] font-semibold transition-colors ${FOCUS_RING} ${
                            displayedEnhancement === tier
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

              {/* Sticky Bottom Action & Progression Dock */}
              <div className="space-y-2.5 border-t border-[#ece5d9] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {primaryAction.kind !== 'none' && primaryAction.kind !== 'consume_info' && (
                    <button
                      type="button"
                      disabled={busy || primaryAction.disabled}
                      title={primaryAction.disabledReasonVi ?? primaryAction.labelVi}
                      data-testid="detail-primary-cta"
                      onClick={() => executePrimaryAction(primaryAction, item, selection.asset)}
                      className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-4 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING} ${
                        primaryAction.kind.startsWith('unequip')
                          ? 'border border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200'
                          : 'bg-[#df7138] text-white shadow-xs hover:bg-[#c85f2c]'
                      }`}
                    >
                      {primaryAction.labelVi}
                    </button>
                  )}

                  {primaryAction.kind === 'consume_info' && (
                    <span className="text-xs font-medium text-slate-600">{primaryAction.labelVi}</span>
                  )}
                </div>

                {selection.asset && (
                  <AssetProgressionControls
                    asset={selection.asset}
                    protectedItem={isProtected}
                    walletBalance={walletBalance}
                    reserved={selection.reserved > 0}
                  />
                )}

                {confirmingDrop && dropState?.visible && !dropState.disabled && dropItem && (
                  <div
                    role="alertdialog"
                    aria-label="Xác nhận thả vật phẩm"
                    data-testid="detail-drop-confirm"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-950"
                  >
                    <p className="min-w-0 flex-1 leading-snug">
                      Thả <strong className="font-semibold">{item.nameVi}</strong> xuống sàn văn phòng?
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(droppingItemId)}
                        data-testid="detail-drop-confirm-btn"
                        onClick={async () => {
                          setConfirmingDrop(false);
                          await dropItem(item, selection.asset);
                        }}
                        className={`inline-flex min-h-8 items-center justify-center rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50 ${FOCUS_RING}`}
                      >
                        Xác nhận thả
                      </button>
                      <button type="button" onClick={() => setConfirmingDrop(false)} className={controlButtonClass}>
                        Hủy
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
              <p className="text-xs font-medium text-slate-600">Chưa có vật phẩm nào được chọn.</p>
              <button
                type="button"
                onClick={openShop}
                className={`min-h-8 rounded-lg bg-[#223042] px-3 text-xs font-semibold text-white hover:bg-[#192433] ${FOCUS_RING}`}
              >
                Khám phá Cửa hàng
              </button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
