import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  CATALOG_CATEGORY_LABELS_VI,
  ITEM_CATALOG,
  getCatalogItemById,
} from '../../config/itemCatalog';
import { getInventoryQuantity } from '../../engine/economyEngine';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useGameStore } from '../../store/useGameStore';
import type { CatalogCategory, CatalogItem } from '../../types/v2';
import { FOCUS_RING } from '../hud/hudTheme';
import { ItemVoxelBadge, PetManagerTab } from './PetManagerTab';

const SHOP_CATEGORIES: Array<{ id: 'all' | CatalogCategory; labelVi: string }> = [
  { id: 'all', labelVi: 'Tất cả' },
  { id: 'desk_decor', labelVi: CATALOG_CATEGORY_LABELS_VI.desk_decor },
  { id: 'pets', labelVi: CATALOG_CATEGORY_LABELS_VI.pets },
  { id: 'pet_accessory', labelVi: CATALOG_CATEGORY_LABELS_VI.pet_accessory },
  { id: 'avatar_style', labelVi: CATALOG_CATEGORY_LABELS_VI.avatar_style },
  { id: 'gift', labelVi: CATALOG_CATEGORY_LABELS_VI.gift },
  { id: 'seasonal', labelVi: CATALOG_CATEGORY_LABELS_VI.seasonal },
];

export const ShopInventoryModal: React.FC = () => {
  const closeActiveModal = useGameStore((s) => s.closeActiveModal);
  const setClothingColorId = useGameStore((s) => s.setClothingColorId);
  const setHasGlasses = useGameStore((s) => s.setHasGlasses);
  const setHasHeadphones = useGameStore((s) => s.setHasHeadphones);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const hasGlasses = useGameStore((s) => s.hasGlasses);
  const hasHeadphones = useGameStore((s) => s.hasHeadphones);
  const setActiveModal = useGameStore((s) => s.setActiveModal);

  const walletBalance = useEconomyStore((s) => s.profile.walletBalance);
  const inventory = useEconomyStore((s) => s.profile.inventory);
  const equippedPet = useEconomyStore((s) => s.profile.equippedPet);
  const transactions = useEconomyStore((s) => s.profile.transactions);
  const activeSeasonalEvent = useEconomyStore((s) => s.world.activeSeasonalEvent);
  const activeShopTab = useEconomyStore((s) => s.activeShopTab);
  const setActiveShopTab = useEconomyStore((s) => s.setActiveShopTab);
  const purchaseItem = useEconomyStore((s) => s.purchaseItem);
  const equipPet = useEconomyStore((s) => s.equipPet);
  const pushToast = useEconomyStore((s) => s.pushToast);

  const [categoryFilter, setCategoryFilter] = useState<'all' | CatalogCategory>('all');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const filteredCatalog = useMemo(() => {
    const base =
      categoryFilter === 'all'
        ? ITEM_CATALOG
        : ITEM_CATALOG.filter((item) => item.category === categoryFilter);
    if (activeSeasonalEvent !== 'normal') {
      return [...base].sort((a, b) => {
        const aMatch = a.seasonalEventId === activeSeasonalEvent ? 1 : 0;
        const bMatch = b.seasonalEventId === activeSeasonalEvent ? 1 : 0;
        return bMatch - aMatch;
      });
    }
    return base;
  }, [categoryFilter, activeSeasonalEvent]);

  const ownedItems = useMemo(() => {
    return inventory
      .map((entry) => {
        const item = getCatalogItemById(entry.itemId);
        return item ? { entry, item } : null;
      })
      .filter((x): x is { entry: (typeof inventory)[number]; item: CatalogItem } => Boolean(x));
  }, [inventory]);

  const ownedPets = useMemo(
    () => ownedItems.filter((x) => x.item.category === 'pets'),
    [ownedItems],
  );
  const ownedPetAccessories = useMemo(
    () => ownedItems.filter((x) => x.item.category === 'pet_accessory'),
    [ownedItems],
  );

  const handleBuy = async (item: CatalogItem) => {
    setBusyItemId(item.id);
    try {
      await purchaseItem(item.id);
    } finally {
      setBusyItemId(null);
    }
  };

  const handleEquipAvatarStyle = (item: CatalogItem) => {
    const payload = item.avatarStylePayload;
    if (!payload) return;
    if (payload.clothingColorId) {
      setClothingColorId(payload.clothingColorId);
      pushToast(`Đã mặc trang phục: ${item.nameVi}`, 'success');
    } else if (payload.unlockHeadphones) {
      setHasHeadphones(!hasHeadphones);
      pushToast(!hasHeadphones ? 'Đã đeo tai nghe!' : 'Đã tháo tai nghe.', 'info');
    } else if (payload.unlockGlasses) {
      setHasGlasses(!hasGlasses);
      pushToast(!hasGlasses ? 'Đã đeo kính thời trang!' : 'Đã tháo kính.', 'info');
    }
  };

  const handleSelectPetFromInventory = async (petItem: CatalogItem) => {
    const nextNick =
      equippedPet?.petId === petItem.id ? equippedPet.nickname : petItem.nameVi;
    await equipPet({
      petId: petItem.id,
      accessoryId: equippedPet?.accessoryId ?? null,
      nickname: nextNick,
    });
  };

  const handleSelectPetAccessory = async (accessoryId: string | null) => {
    if (!equippedPet) {
      pushToast('Hãy chọn 1 thú cưng đang dẫn đi trước khi gắn phụ kiện.', 'warning');
      return;
    }
    await equipPet({
      ...equippedPet,
      accessoryId,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-modal-title"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3 sm:p-4"
      data-testid="shop-inventory-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeActiveModal();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div>
            <h2 id="shop-modal-title" className="text-base font-bold text-slate-900">
              Cửa hàng &amp; Kho đồ Văn phòng
            </h2>
            <p className="text-xs text-slate-600">
              Mua sắm đồ trang trí bàn, thú cưng, trang phục và quà tặng bằng Office Coins (OC)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div
              className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-bold text-amber-900"
              data-testid="shop-wallet-balance"
            >
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
              <span>{walletBalance.toLocaleString('vi-VN')} OC</span>
            </div>
            <button
              type="button"
              onClick={closeActiveModal}
              data-testid="close-shop-modal-btn"
              aria-label="Đóng Cửa hàng và Kho đồ"
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Main Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5">
          {(
            [
              { id: 'shop', label: `Cửa hàng (${ITEM_CATALOG.length})` },
              { id: 'inventory', label: `Kho đồ (${ownedItems.length})` },
              { id: 'pets', label: `Thú cưng (${ownedPets.length})` },
              { id: 'history', label: `Lịch sử giao dịch (${transactions.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveShopTab(tab.id)}
              data-testid={`shop-tab-${tab.id}`}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                activeShopTab === tab.id
                  ? 'bg-[#223042] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeShopTab === 'shop' && (
            <div className="space-y-4">
              {/* Category Filter Strip */}
              <div className="flex flex-wrap gap-1.5">
                {SHOP_CATEGORIES.map((cat) => (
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
                  const qty = getInventoryQuantity(inventory, item.id);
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
          )}

          {activeShopTab === 'inventory' && (
            <div className="space-y-3">
              {ownedItems.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    Kho đồ đang trống. Hãy ghé Cửa hàng để mua đồ trang trí bàn, thú cưng và quà tặng!
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveShopTab('shop')}
                    className={`min-h-[36px] rounded-lg bg-[#223042] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
                  >
                    Mở Cửa hàng
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {ownedItems.map(({ entry, item }) => {
                    const payload = item.avatarStylePayload;
                    const isEquippedShirt = Boolean(
                      payload?.clothingColorId && clothingColorId === payload.clothingColorId,
                    );
                    const isEquippedGlasses = Boolean(payload?.unlockGlasses && hasGlasses);
                    const isEquippedHeadphones = Boolean(payload?.unlockHeadphones && hasHeadphones);
                    const isEquippedAvatarStyle =
                      isEquippedShirt || isEquippedGlasses || isEquippedHeadphones;
                    const avatarStyleLabel = isEquippedShirt
                      ? 'Đang mặc'
                      : isEquippedGlasses || isEquippedHeadphones
                        ? 'Đang đeo (Tháo)'
                        : payload?.unlockGlasses || payload?.unlockHeadphones
                          ? 'Đeo vào'
                          : 'Sử dụng';
                    const isEquippedPet = equippedPet?.petId === item.id;

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <ItemVoxelBadge item={item} />
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate text-sm font-bold text-slate-900">
                              {item.nameVi}
                            </h3>
                            <p className="text-[11px] text-slate-600">
                              {CATALOG_CATEGORY_LABELS_VI[item.category]} · SL: {entry.quantity}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-2.5">
                          {item.category === 'avatar_style' && (
                            <button
                              type="button"
                              data-testid={`equip-style-${item.id}`}
                              onClick={() => handleEquipAvatarStyle(item)}
                              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                                isEquippedAvatarStyle
                                  ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                                  : 'bg-[#223042] text-white hover:bg-[#192433]'
                              }`}
                            >
                              {avatarStyleLabel}
                            </button>
                          )}
                          {(item.category === 'desk_decor' || item.deskPlaceable) && (
                            <button
                              type="button"
                              onClick={() => setActiveModal('deskEditor')}
                              className={`min-h-[34px] rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-blue-700 ${FOCUS_RING}`}
                            >
                              Đặt lên bàn
                            </button>
                          )}
                          {item.category === 'pets' && (
                            <button
                              type="button"
                              onClick={() => void handleSelectPetFromInventory(item)}
                              className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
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
                              className={`min-h-[34px] rounded-lg bg-amber-700 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-amber-800 ${FOCUS_RING}`}
                            >
                              Gắn cho Pet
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
            </div>
          )}

          {activeShopTab === 'pets' && (
            <PetManagerTab
              equippedPet={equippedPet}
              ownedPets={ownedPets}
              ownedPetAccessories={ownedPetAccessories}
              onEquipPet={equipPet}
              onSelectAccessory={handleSelectPetAccessory}
              onOpenShopPets={() => {
                setCategoryFilter('pets');
                setActiveShopTab('shop');
              }}
            />
          )}

          {activeShopTab === 'history' && (
            <div className="space-y-2" data-testid="transaction-history-list">
              {transactions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
                  Chưa có giao dịch nào. Hãy chơi mini-game hoặc hoàn thành nhiệm vụ để nhận OC!
                </div>
              ) : (
                transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{tx.labelVi}</div>
                      <div className="text-[11px] text-slate-600">
                        {new Date(tx.createdAt).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        tx.type === 'earn' ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {tx.type === 'earn' ? `+${tx.amount}` : `-${tx.amount}`} OC
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Consistent Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-5 py-2.5 text-xs text-slate-600">
          <span>Nhấn Esc để đóng Cửa hàng &amp; Kho đồ</span>
          <button
            type="button"
            onClick={closeActiveModal}
            className={`min-h-[34px] rounded-lg bg-[#223042] px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

export default ShopInventoryModal;
