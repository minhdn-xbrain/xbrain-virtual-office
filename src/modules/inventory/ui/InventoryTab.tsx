import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Lock, Pin, Star } from 'lucide-react';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { CatalogBrowseControls } from '../../../ui/hud/CatalogBrowseControls';
import {
  MAX_INVENTORY_QUICKBAR,
  type CatalogCategory,
  type CatalogItem,
  type EquippedPetLoadout,
  type InventoryEntry,
} from '../../../kernel/types/inventory';
import type { AvatarCosmetics, AvatarCosmeticSlot } from '../../../kernel/types/customization';
import type { InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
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

interface InventoryTabProps {
  ownedItems: Array<{ entry: InventoryEntry; item: ItemDefinition }>;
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

const actionStyle = `min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 ${FOCUS_RING}`;
const dragType = 'application/x-office-item';

export function InventoryTab({
  ownedItems,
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
  // undefined follows selection from the existing quickbar; null explicitly clears local details.
  const [selectedSlot, setSelectedSlot] = useState<string | null>();
  const [browse, setBrowse] = useState(DEFAULT_INVENTORY_BROWSE);
  const [busy, setBusy] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState<'ready' | 'loading' | 'error'>('ready');
  const refreshOperation = useRef<object | undefined>(undefined);
  const categoryRef = useRef<HTMLSelectElement>(null);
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
    setSelectedSlot(null);
  }

  const tiles = ownedItems.flatMap(({ item, entry }) => {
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
  });
  const categories = inventoryCategoryOptions(tiles);
  // Keep an active filter legible if its last tile disappears in an authoritative refresh.
  if (browse.category !== 'all' && !categories.includes(browse.category)) categories.push(browse.category);
  const grid = filterInventoryTiles(tiles, browse, favoriteCatalogItemIds);
  const visibleTiles = grid.slice(0, browse.limit);
  const selection =
    selectedSlot === undefined
      ? grid.find(({ item }) => item.id === selectedItemId)
      : visibleTiles.find(({ key }) => key === selectedSlot);
  const item = selection?.item;
  const isProtected = !!item && protectedCatalogItemIds.includes(item.id);
  const isFavorite = !!item && favoriteCatalogItemIds.includes(item.id);
  const cosmetics = item?.avatarStylePayload;
  const cosmeticSlot = cosmetics?.clothingColorId
    ? 'shirt'
    : cosmetics?.unlockGlasses
      ? 'glasses'
      : cosmetics?.unlockHeadphones
        ? 'headphones'
        : null;
  const equippedCosmetic = cosmeticSlot && avatarCosmetics[cosmeticSlot] === item?.id;
  const equipment = [
    ['Áo', avatarCosmetics.shirt],
    ['Kính', avatarCosmetics.glasses],
    ['Tai nghe', avatarCosmetics.headphones],
    ['Thú cưng', equippedPet?.petId],
    ['Phụ kiện', equippedPet?.accessoryId],
  ] as const;

  function select(key: string, id: string) {
    setSelectedSlot(key);
    useInventoryStore.setState({ selectedItemId: id });
  }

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
    if (!ownedItems.some(({ item }) => item.id === id) || index >= MAX_INVENTORY_QUICKBAR) return;
    const next = [...quickbarItemIds];
    const from = next.indexOf(id);
    if (from >= 0) {
      next.splice(from, 1);
      next.splice(index, 0, id);
    } else if (index < next.length) next[index] = id;
    else next.push(id);
    void saveBar(next);
  }

  function useSelected(target: ItemDefinition, asset?: InventoryAsset) {
    const style = target.avatarStylePayload;
    if (style?.clothingColorId) void handleEquipAvatarStyle(target, 'shirt');
    else if (style?.unlockGlasses) void handleEquipAvatarStyle(target, 'glasses');
    else if (style?.unlockHeadphones) void handleEquipAvatarStyle(target, 'headphones');
    else if (target.category === 'pets') void handleSelectPetFromInventory(target, asset?.assetId);
    else if (target.category === 'pet_accessory') void handleSelectPetAccessory(target.id, asset?.assetId);
    else if (target.capabilities.place) openDeskEditor();
    else if (
      target.capabilities.gift &&
      !protectedCatalogItemIds.includes(target.id) &&
      (!asset || !reservations.has(asset.assetId))
    )
      openGifts(target.id, asset);
    else detailRef.current?.focus();
  }

  return (
    <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <aside className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        {character}
        <h3 className="text-xs font-bold">Đang trang bị</h3>
        <div className="grid grid-cols-3 gap-1.5">
          {equipment.map(([label, id]) => {
            const equipped = id && getItemDefinition(id, catalogRevisions);
            return (
              <div
                key={label}
                className="grid min-h-12 place-items-center rounded-lg border border-slate-200 text-center text-[10px]"
                title={equipped ? equipped.nameVi : label}
              >
                {equipped && <ItemVoxelBadge item={equipped} compact />}
                <span>{label}</span>
              </div>
            );
          })}
        </div>
        <button type="button" onClick={openShop} className={actionStyle}>
          Mở Cửa hàng
        </button>
      </aside>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold">
            Danh mục kho đồ
            <select
              ref={categoryRef}
              aria-label="Danh mục kho đồ"
              className={actionStyle}
              value={browse.category}
              onChange={(event) => changeFilters({ category: event.currentTarget.value as CatalogCategory | 'all' })}
            >
              <option value="all">Tất cả</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {CATALOG_CATEGORY_LABELS_VI[category]}
                </option>
              ))}
            </select>
          </label>
          {refreshInventory && (
            <button
              type="button"
              aria-disabled={refreshStatus === 'loading'}
              className={`${actionStyle} aria-disabled:opacity-50`}
              onClick={refresh}
            >
              {refreshStatus === 'error' ? 'Thử tải lại kho đồ' : 'Tải lại kho đồ'}
            </button>
          )}
        </div>
        {!refreshInventory && (
          <p className="text-xs text-slate-600">
            Đang hiển thị kho đồ hiện có. Không thể tải lại thủ công trong phiên này.
          </p>
        )}
        {refreshInventory && refreshStatus === 'loading' && <p role="status">Đang tải lại kho đồ…</p>}
        {refreshInventory && refreshStatus === 'error' && (
          <p role="alert">Không thể tải lại kho đồ. Đang dùng dữ liệu tải thành công gần nhất.</p>
        )}
        <CatalogBrowseControls
          query={browse.query}
          setQuery={(query) => changeFilters({ query })}
          rank={browse.rank}
          setRank={(rank) => changeFilters({ rank })}
          sort={browse.sort}
          setSort={(sort) => changeFilters({ sort })}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={browse.favoritesOnly}
              onChange={(event) => changeFilters({ favoritesOnly: event.target.checked })}
            />{' '}
            Chỉ hiện yêu thích
          </label>
          {(browse.category !== 'all' ||
            browse.query !== '' ||
            browse.rank !== 'all' ||
            browse.sort !== 'default' ||
            browse.favoritesOnly) && (
            <button
              type="button"
              className={actionStyle}
              onClick={() => {
                changeFilters(DEFAULT_INVENTORY_BROWSE);
                categoryRef.current?.focus();
              }}
            >
              Xóa bộ lọc kho đồ
            </button>
          )}
        </div>
        <div
          className="grid grid-cols-[repeat(auto-fill,minmax(3rem,1fr))] gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-2"
          aria-label="Ô vật phẩm"
          aria-busy={refreshStatus === 'loading'}
        >
          {visibleTiles.map(({ key, item: entry, quantity, reserved, asset }) => {
            const favorite = favoriteCatalogItemIds.includes(entry.id);
            const protect = protectedCatalogItemIds.includes(entry.id);
            return (
              <button
                key={key}
                type="button"
                draggable
                title={`${entry.nameVi} · ${quantity}${reserved ? ` · Đang dùng ${reserved}` : ''}`}
                aria-pressed={selection?.key === key}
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
                className={`relative grid aspect-square place-items-center overflow-hidden rounded-lg border bg-white ${FOCUS_RING} ${selection?.key === key ? 'border-[#df7138] ring-2 ring-[#df7138]' : 'border-slate-300'}`}
              >
                <ItemVoxelBadge item={entry} compact />
                <span className="absolute left-0.5 top-0.5">
                  <ItemRankBadge rank={entry.rank} />
                </span>
                <span className="absolute right-0.5 top-0.5 flex flex-col gap-0.5 text-amber-700">
                  {favorite && <Star size={9} fill="currentColor" />}
                  {protect && <Lock size={9} />}
                </span>
                <span className="absolute left-0.5 bottom-0.5 text-[9px] font-bold text-emerald-800">
                  {reserved ? `Dùng ${reserved}` : asset?.enhancement ? `+${asset.enhancement}` : ''}
                </span>
                <span className="absolute right-0.5 bottom-0.5 text-[10px] font-semibold">{quantity}</span>
              </button>
            );
          })}
          {!grid.length && refreshStatus === 'ready' && (
            <p className="col-span-full p-2 text-sm text-slate-600">Không có vật phẩm phù hợp.</p>
          )}
        </div>
        {grid.length > browse.limit && (
          <button
            type="button"
            className={actionStyle}
            onClick={() => setBrowse((previous) => ({ ...previous, limit: previous.limit + INVENTORY_PAGE_SIZE }))}
          >
            Xem thêm
          </button>
        )}
        <div aria-label="Chỉnh sửa thanh nhanh" className="space-y-1 rounded-xl border border-slate-200 p-2">
          <h3 className="text-xs font-bold">Thanh nhanh</h3>
          <div className="grid grid-cols-8 gap-1">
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
                      else if (id) select(id, id);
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
                    className={`grid aspect-square w-full place-items-center overflow-hidden rounded-lg border border-slate-300 bg-white text-xs text-slate-500 ${FOCUS_RING}`}
                  >
                    {pinned ? <ItemVoxelBadge item={pinned} compact /> : index + 1}
                  </button>
                  {pinned && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Bỏ ghim ${pinned.nameVi}`}
                      onClick={() => void saveBar(quickbarItemIds.filter((entry) => entry !== id))}
                      className="absolute top-0 right-0 grid h-6 w-6 place-items-center rounded-md bg-white/90 text-slate-700"
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {item && selection && (
          <section
            ref={detailRef}
            tabIndex={-1}
            aria-label="Thao tác vật phẩm"
            className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"
          >
            <div className="flex items-center gap-2">
              <strong className="text-sm">{item.nameVi}</strong>
              <ItemRankBadge rank={item.rank} />
            </div>
            <p className="text-xs text-slate-600">{item.descriptionVi}</p>
            {selection.asset && (
              <p className="break-all text-xs text-slate-500">
                {selection.asset.assetId} · +{selection.asset.enhancement}
              </p>
            )}
            {selection.reserved > 0 && (
              <p className="text-xs text-emerald-800">{selection.reserved} đang trang bị hoặc đặt trên bàn</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                className={actionStyle}
                disabled={
                  busy || (!quickbarItemIds.includes(item.id) && quickbarItemIds.length >= MAX_INVENTORY_QUICKBAR)
                }
                onClick={() =>
                  void saveBar(
                    quickbarItemIds.includes(item.id)
                      ? quickbarItemIds.filter((id) => id !== item.id)
                      : [...quickbarItemIds, item.id],
                  )
                }
              >
                <Pin size={12} className="mr-1 inline" />
                {quickbarItemIds.includes(item.id) ? 'Bỏ ghim' : 'Ghim'}
              </button>
              {quickbarItemIds.includes(item.id) && (
                <>
                  <button
                    type="button"
                    className={actionStyle}
                    disabled={busy || quickbarItemIds[0] === item.id}
                    onClick={() => placePinned(item.id, quickbarItemIds.indexOf(item.id) - 1)}
                  >
                    Chuyển trái
                  </button>
                  <button
                    type="button"
                    className={actionStyle}
                    disabled={busy || quickbarItemIds.at(-1) === item.id}
                    onClick={() => placePinned(item.id, quickbarItemIds.indexOf(item.id) + 1)}
                  >
                    Chuyển phải
                  </button>
                </>
              )}
              <button
                type="button"
                className={actionStyle}
                aria-pressed={isFavorite}
                onClick={() => void setInventoryFavorite([item.id], !isFavorite)}
              >
                {isFavorite ? '★' : '☆'} Yêu thích
              </button>
              <button
                type="button"
                className={actionStyle}
                aria-pressed={isProtected}
                onClick={() => void setItemProtection(item.id, !isProtected)}
              >
                {isProtected ? 'Bỏ bảo vệ' : 'Bảo vệ'}
              </button>
              {(item.capabilities.place || item.capabilities.equip) && (
                <button type="button" className={actionStyle} onClick={() => useSelected(item, selection.asset)}>
                  {item.capabilities.place && !item.capabilities.equip
                    ? 'Đặt lên bàn'
                    : equippedCosmetic
                      ? 'Tháo trang phục'
                      : 'Trang bị'}
                </button>
              )}
              {item.capabilities.gift && !isProtected && selection.reserved === 0 && (
                <button type="button" className={actionStyle} onClick={() => openGifts(item.id, selection.asset)}>
                  Tặng
                </button>
              )}
              {item.capabilities.trade && !isProtected && selection.reserved === 0 && (
                <button type="button" className={actionStyle} onClick={() => openMarket(item.id, selection.asset)}>
                  Chợ
                </button>
              )}
              {dropItem &&
                item.capabilities.drop &&
                !isProtected &&
                selection.reserved === 0 &&
                usedQuantity(item.id) <
                  (ownedItems.find(({ item: listed }) => listed.id === item.id)?.entry.quantity ?? 0) && (
                  <button
                    type="button"
                    className={actionStyle}
                    disabled={Boolean(droppingItemId)}
                    onClick={() => void dropItem(item, selection.asset)}
                  >
                    Thả xuống
                  </button>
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
          </section>
        )}
      </div>
    </div>
  );
}
