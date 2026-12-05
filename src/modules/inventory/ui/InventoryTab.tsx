import { useState } from 'react';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { CatalogBrowseControls, compareCatalogItems, matchesCatalogText, type CatalogRankFilter, type CatalogSort } from '../../../ui/hud/CatalogBrowseControls';
import { MAX_INVENTORY_FAVORITES, type CatalogCategory, type CatalogItem, type EquippedPetLoadout, type InventoryEntry } from '../../../kernel/types/inventory';
import type { AvatarCosmetics, AvatarCosmeticSlot } from '../../../kernel/types/customization';
import type { AssetSource, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { CATALOG_CATEGORY_LABELS_VI } from '../domain/itemCatalog';
import { useInventoryStore } from '../store/useInventoryStore';
import { AssetProgressionControls } from './AssetProgressionControls';
import { ItemVoxelBadge } from './PetManagerTab';

interface InventoryTabProps {
  ownedItems: Array<{ entry: InventoryEntry; item: ItemDefinition }>;
  equippedPet: EquippedPetLoadout | null;
  walletBalance: number;
  usedQuantity: (itemId: string) => number;
  avatarCosmetics: AvatarCosmetics;
  openShop: () => void;
  dropItem?: (item: CatalogItem) => Promise<void>;
  droppingItemId?: string | null;
  openDeskEditor: () => void;
  handleEquipAvatarStyle: (item: CatalogItem, slot: AvatarCosmeticSlot) => Promise<void>;
  handleSelectPetFromInventory: (item: CatalogItem) => Promise<void>;
  handleSelectPetAccessory: (accessoryId: string | null) => Promise<void>;
}

export function InventoryTab({
  ownedItems, equippedPet, walletBalance, usedQuantity, avatarCosmetics, openShop, openDeskEditor,
  handleEquipAvatarStyle, handleSelectPetFromInventory, handleSelectPetAccessory, dropItem, droppingItemId,
}: InventoryTabProps) {
  const assets = useInventoryStore((state) => state.inventoryAssets);
  const reservations = useInventoryStore((state) => state.reservations);
  const protectedIds = useInventoryStore((state) => state.protectedCatalogItemIds);
  const setProtection = useInventoryStore((state) => state.setItemProtection);
  const favoriteIds = useInventoryStore((state) => state.favoriteCatalogItemIds);
  const setFavorite = useInventoryStore((state) => state.setInventoryFavorite);
  const [savingProtection, setSavingProtection] = useState<string | null>(null);
  const toggleProtection = async (itemId: string) => {
    if (savingProtection) return;
    setSavingProtection(itemId);
    try { await setProtection(itemId, !protectedIds.includes(itemId)); } finally { setSavingProtection(null); }
  };
  const [query, setQuery] = useState('');
  const [rank, setRank] = useState<CatalogRankFilter>('all');
  const [sort, setSort] = useState<CatalogSort>('default');
  const [category, setCategory] = useState<CatalogCategory | 'all'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [limit, setLimit] = useState(24);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [savingFavorites, setSavingFavorites] = useState(false);
  const updateFavorites = async (ids: string[], favorite: boolean) => {
    if (savingFavorites) return;
    setSavingFavorites(true);
    try {
      if (await setFavorite(ids, favorite)) setSelectedIds((selected) => selected.filter((id) => !ids.includes(id)));
    } finally {
      setSavingFavorites(false);
    }
  };
  const visibleItems = ownedItems
    .filter(({ item }) => (category === 'all' || item.category === category) &&
      (!favoritesOnly || favoriteIds.includes(item.id)) &&
      (rank === 'all' || item.rank === rank) && matchesCatalogText(item, query))
    .sort((a, b) => compareCatalogItems(a.item, b.item, sort));
  return (
    <div className="space-y-3">
      {ownedItems.length > 0 && <>
        <CatalogBrowseControls query={query} setQuery={setQuery} rank={rank} setRank={setRank} sort={sort} setSort={setSort} />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">Danh mục
            <select value={category} onChange={(event) => setCategory(event.target.value as CatalogCategory | 'all')}
              className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2 ${FOCUS_RING}`}>
              <option value="all">Tất cả</option>
              {Object.entries(CATALOG_CATEGORY_LABELS_VI).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={favoritesOnly} onChange={(event) => setFavoritesOnly(event.target.checked)} />
            Chỉ hiện yêu thích
          </label>
        </div>
        {selectedIds.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Hành động với vật phẩm đã chọn">
          <span>{selectedIds.length} vật phẩm đã chọn</span>
          <button type="button" disabled={savingFavorites} onClick={() => void updateFavorites(selectedIds, true)}
            className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2 ${FOCUS_RING}`}>Thêm vào yêu thích</button>
          <button type="button" disabled={savingFavorites} onClick={() => void updateFavorites(selectedIds, false)}
            className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2 ${FOCUS_RING}`}>Bỏ yêu thích</button>
          <button type="button" onClick={() => setSelectedIds([])} className={`min-h-9 px-2 ${FOCUS_RING}`}>Bỏ chọn tất cả</button>
        </div>}
      </>}
      {ownedItems.length > 0 && visibleItems.length === 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
          <span>Không tìm thấy vật phẩm phù hợp.</span>
          <button
            type="button"
            onClick={() => { setQuery(''); setRank('all'); setSort('default'); setCategory('all'); setFavoritesOnly(false); }}
            className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}
          >
            Xóa bộ lọc
          </button>
        </div>
      )}
      {ownedItems.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-slate-600">
            Kho đồ đang trống. Hãy ghé Cửa hàng để mua đồ trang trí bàn, thú cưng và quà tặng!
          </p>
          <button
            type="button"
            onClick={openShop}
            className={`min-h-9 rounded-lg bg-[#223042] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
          >
            Mở Cửa hàng
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleItems.slice(0, limit).map(({ entry, item }) => {
            const payload = item.avatarStylePayload;
            const slot = payload?.clothingColorId ? 'shirt' : payload?.unlockGlasses ? 'glasses' : payload?.unlockHeadphones ? 'headphones' : null;
            const isEquippedAvatarStyle = slot && avatarCosmetics[slot] === item.id;
            const isEquippedPet = equippedPet?.petId === item.id;
            const isProtected = protectedIds.includes(item.id);
            const isFavorite = favoriteIds.includes(item.id);
            const inUse = usedQuantity(item.id) + Number(Boolean(isEquippedAvatarStyle));
            const ownedAssets = assets.filter((asset) => asset.itemId === item.id);

            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5"
              >
                <div className="flex items-start gap-3">
                  <ItemVoxelBadge item={item} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate text-sm font-bold text-slate-900">{item.nameVi}</h3>
                      <ItemRankBadge rank={item.rank} />
                    </div>
                    <p className="text-[11px] text-slate-600">
                      {CATALOG_CATEGORY_LABELS_VI[item.category]} · {Math.max(0, entry.quantity - inUse)}/{entry.quantity} khả dụng
                    </p>
                    <p className="mt-1 text-xs text-slate-600">{item.descriptionVi}</p>
                  </div>
                  <input type="checkbox" aria-label={`Chọn ${item.nameVi}`} checked={selectedIds.includes(item.id)}
                    className={`h-5 w-5 shrink-0 cursor-pointer accent-slate-800 ${FOCUS_RING}`}
                    disabled={savingFavorites || (selectedIds.length >= MAX_INVENTORY_FAVORITES && !selectedIds.includes(item.id))}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setSelectedIds((selected) => checked ? [...selected, item.id] : selected.filter((id) => id !== item.id));
                    }} />
                </div>

                {ownedAssets.length > 0 && <details className="mt-2 text-xs">
                  <summary className="cursor-pointer font-medium text-slate-700">Chi tiết sở hữu ({ownedAssets.length})</summary>
                  <p className="mt-1 text-slate-600">{item.edition && `${item.edition} · `}{item.binding === 'account' ? 'Gắn với tài khoản' : 'Có thể sở hữu độc lập'}
                    {item.capabilities.gift && ' · Có thể tặng'}{item.capabilities.trade && ' · Có thể trao đổi'}</p>
                  <ul className="mt-1 space-y-1">
                    {ownedAssets.map((asset) => <li key={asset.assetId} className="break-all">
                      {asset.kind === 'instance' ? 'Bản thể' : asset.kind === 'entitlement' ? 'Mở khóa gắn tài khoản' : 'Lô vật phẩm'} · {asset.quantity}
                      <p className="text-slate-600">{sourceLabels[asset.source]} · {new Date(asset.acquiredAt).toLocaleDateString('vi-VN')}
                        {reservations.has(asset.assetId) && ' · Đang trang bị hoặc đặt trên bàn'}</p>
                      {asset.kind === 'instance' && <p className="text-slate-600">Mã bản thể {asset.assetId}</p>}
                      <AssetProgressionControls asset={asset} protectedItem={isProtected} walletBalance={walletBalance} reserved={reservations.has(asset.assetId)} />
                    </li>)}
                  </ul>
                </details>}
                <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-2.5">
                  <button type="button" aria-pressed={isProtected} disabled={savingProtection !== null}
                    aria-label={`Bảo vệ ${item.nameVi}`}
                    onClick={() => void toggleProtection(item.id)}
                    className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}>
                    {isProtected ? 'Đang bảo vệ' : 'Bảo vệ'}
                  </button>
                  <button type="button" aria-pressed={isFavorite} aria-label={`Yêu thích ${item.nameVi}`}
                    disabled={savingFavorites} onClick={() => void updateFavorites([item.id], !isFavorite)}
                    className={`min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 ${FOCUS_RING}`}>
                    {isFavorite ? '★' : '☆'}
                  </button>
                  {slot && (
                    <button
                      type="button"
                      data-testid={`equip-style-${item.id}`}
                      disabled={Boolean(droppingItemId)}
                      onClick={() => void handleEquipAvatarStyle(item, slot)}
                      className={`min-h-9 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                        isEquippedAvatarStyle
                          ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                          : 'bg-[#223042] text-white hover:bg-[#192433]'
                      }`}
                    >
                      {isEquippedAvatarStyle ? 'Tháo trang phục' : 'Trang bị'}
                    </button>
                  )}
                  {(item.category === 'desk_decor' || item.deskPlaceable) && (
                    <button
                      type="button"
                      onClick={openDeskEditor}
                      className={`min-h-9 rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-700 ${FOCUS_RING}`}
                    >
                      Đặt lên bàn
                    </button>
                  )}
                  {item.category === 'pets' && (
                    <button
                      type="button"
                      onClick={() => void handleSelectPetFromInventory(item)}
                      className={`min-h-9 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                        isEquippedPet
                          ? 'bg-emerald-700 text-white'
                          : 'bg-orange-700 text-white hover:bg-orange-800'
                      }`}
                    >
                      {isEquippedPet ? 'Đang đi cùng' : 'Dẫn đi cùng'}
                    </button>
                  )}
                  {item.category === 'pet_accessory' && (
                    <button
                      type="button"
                      onClick={() => void handleSelectPetAccessory(item.id)}
                      className={`min-h-9 rounded-lg bg-amber-700 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-amber-800 ${FOCUS_RING}`}
                    >
                      Gắn cho Pet
                    </button>
                  )}
                  {dropItem && item.capabilities.drop && !isProtected && inUse < entry.quantity && (
                    <button type="button" disabled={Boolean(droppingItemId)} onClick={() => void dropItem(item)}
                      className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 ${FOCUS_RING}`}>
                      Thả xuống
                    </button>
                  )}
                  {item.category === 'gift' && (
                    <span className="py-1 text-[11px] font-medium text-slate-600">
                      Nhấn vào đồng nghiệp để tặng
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {visibleItems.length > limit && <button type="button" onClick={() => setLimit(limit + 24)}
        className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm ${FOCUS_RING}`}>Xem thêm vật phẩm</button>}
    </div>
  );
}

const sourceLabels: Record<AssetSource, string> = {
  legacy: 'Kho đồ trước đây', starter: 'Vật phẩm khởi đầu', shop: 'Cửa hàng', craft: 'Chế tạo', gift: 'Quà tặng',
  market: 'Chợ', trade: 'Trao đổi', refund: 'Hoàn trả', pickup: 'Nhặt trong văn phòng', recycle: 'Tái chế',
  admin: 'Quản trị cấp', other: 'Hoạt động văn phòng',
};
