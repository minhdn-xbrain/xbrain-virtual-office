import React, { useMemo, useState } from 'react';
import {
  CATALOG_CATEGORY_LABELS_VI,
  ITEM_CATALOG,
  getCatalogItemById,
} from '../../config/itemCatalog';
import { getInventoryQuantity } from '../../engine/economyEngine';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useGameStore } from '../../store/useGameStore';
import type { CatalogCategory, CatalogItem } from '../../types/v2';

const SHOP_CATEGORIES: Array<{ id: 'all' | CatalogCategory; labelVi: string }> = [
  { id: 'all', labelVi: 'Tất cả' },
  { id: 'desk_decor', labelVi: CATALOG_CATEGORY_LABELS_VI.desk_decor },
  { id: 'pets', labelVi: CATALOG_CATEGORY_LABELS_VI.pets },
  { id: 'pet_accessory', labelVi: CATALOG_CATEGORY_LABELS_VI.pet_accessory },
  { id: 'avatar_style', labelVi: CATALOG_CATEGORY_LABELS_VI.avatar_style },
  { id: 'gift', labelVi: CATALOG_CATEGORY_LABELS_VI.gift },
  { id: 'seasonal', labelVi: CATALOG_CATEGORY_LABELS_VI.seasonal },
];

function ItemVoxelBadge({ item }: { item: CatalogItem }) {
  return (
    <div
      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 shadow-inner"
      style={{ backgroundColor: `${item.palette.primary}18` }}
    >
      <svg viewBox="0 0 36 36" className="h-9 w-9" aria-hidden="true">
        <rect x="6" y="18" width="24" height="12" rx="2" fill={item.palette.secondary} />
        <rect x="9" y="8" width="18" height="14" rx="2" fill={item.palette.primary} />
        <rect x="14" y="12" width="8" height="6" rx="1" fill={item.palette.accent} />
      </svg>
    </div>
  );
}

export const ShopInventoryModal: React.FC = () => {
  const closeActiveModal = useGameStore((s) => s.closeActiveModal);
  const setClothingColorId = useGameStore((s) => s.setClothingColorId);
  const setHasGlasses = useGameStore((s) => s.setHasGlasses);
  const setHasHeadphones = useGameStore((s) => s.setHasHeadphones);
  const clothingColorId = useGameStore((s) => s.clothingColorId);
  const hasGlasses = useGameStore((s) => s.hasGlasses);
  const hasHeadphones = useGameStore((s) => s.hasHeadphones);
  const setActiveModal = useGameStore((s) => s.setActiveModal);

  const profile = useEconomyStore((s) => s.profile);
  const world = useEconomyStore((s) => s.world);
  const activeShopTab = useEconomyStore((s) => s.activeShopTab);
  const setActiveShopTab = useEconomyStore((s) => s.setActiveShopTab);
  const purchaseItem = useEconomyStore((s) => s.purchaseItem);
  const equipPet = useEconomyStore((s) => s.equipPet);
  const pushToast = useEconomyStore((s) => s.pushToast);

  const [categoryFilter, setCategoryFilter] = useState<'all' | CatalogCategory>('all');
  const [petNicknameInput, setPetNicknameInput] = useState<string>(
    profile.equippedPet?.nickname ?? '',
  );
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const filteredCatalog = useMemo(() => {
    const base =
      categoryFilter === 'all'
        ? ITEM_CATALOG
        : ITEM_CATALOG.filter((item) => item.category === categoryFilter);
    // Highlight items matching the active seasonal event at the top when viewing all/seasonal
    if (world.activeSeasonalEvent !== 'normal') {
      return [...base].sort((a, b) => {
        const aMatch = a.seasonalEventId === world.activeSeasonalEvent ? 1 : 0;
        const bMatch = b.seasonalEventId === world.activeSeasonalEvent ? 1 : 0;
        return bMatch - aMatch;
      });
    }
    return base;
  }, [categoryFilter, world.activeSeasonalEvent]);

  const ownedItems = useMemo(() => {
    return profile.inventory
      .map((entry) => {
        const item = getCatalogItemById(entry.itemId);
        return item ? { entry, item } : null;
      })
      .filter((x): x is { entry: (typeof profile.inventory)[number]; item: CatalogItem } => Boolean(x));
  }, [profile.inventory]);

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

  const handleSelectPet = async (petItem: CatalogItem) => {
    const nextNick =
      petNicknameInput.trim() ||
      (profile.equippedPet?.petId === petItem.id ? profile.equippedPet.nickname : petItem.nameVi);
    await equipPet({
      petId: petItem.id,
      accessoryId: profile.equippedPet?.accessoryId ?? null,
      nickname: nextNick,
    });
    setPetNicknameInput(nextNick);
  };

  const handleSelectPetAccessory = async (accessoryId: string | null) => {
    if (!profile.equippedPet) {
      pushToast('Hãy chọn 1 thú cưng đang dẫn đi trước khi gắn phụ kiện.', 'warning');
      return;
    }
    await equipPet({
      ...profile.equippedPet,
      accessoryId,
    });
  };

  const handleSavePetNickname = async () => {
    if (!profile.equippedPet) return;
    await equipPet({
      ...profile.equippedPet,
      nickname: petNicknameInput.trim() || 'Bạn nhỏ',
    });
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
      data-testid="shop-inventory-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeActiveModal();
      }}
    >
      <div className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cửa hàng & Kho đồ Văn phòng
            </h2>
            <p className="text-xs text-slate-500">
              Mua sắm đồ trang trí bàn, thú cưng, trang phục và quà tặng bằng Office Coins (OC)
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div
              className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-bold text-amber-800"
              data-testid="shop-wallet-balance"
            >
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" />
              <span>{profile.walletBalance.toLocaleString('vi-VN')} OC</span>
            </div>
            <button
              type="button"
              onClick={closeActiveModal}
              data-testid="close-shop-modal-btn"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Đóng (Esc)
            </button>
          </div>
        </div>

        {/* Main Tabs */}
        <div className="flex items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2.5">
          {(
            [
              { id: 'shop', label: `Cửa hàng (${ITEM_CATALOG.length})` },
              { id: 'inventory', label: `Kho đồ (${ownedItems.length})` },
              { id: 'pets', label: `Thú cưng (${ownedPets.length})` },
              { id: 'history', label: `Lịch sử giao dịch (${profile.transactions.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveShopTab(tab.id)}
              data-testid={`shop-tab-${tab.id}`}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeShopTab === tab.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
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
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      categoryFilter === cat.id
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat.labelVi}
                  </button>
                ))}
              </div>

              {/* Catalog Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filteredCatalog.map((item) => {
                  const qty = getInventoryQuantity(profile.inventory, item.id);
                  const alreadyOwned = !item.consumable && qty > 0;
                  const canAfford = profile.walletBalance >= item.price;
                  const isFeaturedSeasonal =
                    world.activeSeasonalEvent !== 'normal' &&
                    item.seasonalEventId === world.activeSeasonalEvent;

                  return (
                    <div
                      key={item.id}
                      data-testid={`shop-item-${item.id}`}
                      className={`flex flex-col justify-between rounded-xl border p-3.5 transition-shadow hover:shadow-sm ${
                        isFeaturedSeasonal
                          ? 'border-rose-300 bg-rose-50/40'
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
                              <span className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                Mùa lễ
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">
                            {item.descriptionVi}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
                        <span className="text-xs font-bold text-amber-700">
                          {item.price} OC
                          {qty > 0 && (
                            <span className="ml-1.5 text-[11px] font-medium text-emerald-700">
                              (Có {qty})
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          disabled={alreadyOwned || !canAfford || busyItemId === item.id}
                          onClick={() => void handleBuy(item)}
                          data-testid={`buy-item-${item.id}`}
                          className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                            alreadyOwned
                              ? 'cursor-default bg-emerald-50 text-emerald-700'
                              : canAfford
                                ? 'bg-slate-900 text-white hover:bg-slate-800'
                                : 'cursor-not-allowed bg-slate-100 text-slate-400'
                          }`}
                        >
                          {alreadyOwned
                            ? 'Đã sở hữu'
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
                <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
                  Kho đồ đang trống. Hãy ghé tab Cửa hàng để mua sắm nhé!
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {ownedItems.map(({ entry, item }) => {
                    const isEquippedShirt =
                      item.avatarStylePayload?.clothingColorId &&
                      clothingColorId === item.avatarStylePayload.clothingColorId;
                    const isEquippedPet = profile.equippedPet?.petId === item.id;

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <ItemVoxelBadge item={item} />
                          <div className="min-w-0 flex-1">
                            <h3 className="truncate text-sm font-bold text-slate-900">
                              {item.nameVi}
                            </h3>
                            <p className="text-[11px] text-slate-500">
                              {CATALOG_CATEGORY_LABELS_VI[item.category]} · SL: {entry.quantity}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 flex justify-end gap-2 border-t border-slate-200/70 pt-2">
                          {item.category === 'avatar_style' && (
                            <button
                              type="button"
                              onClick={() => handleEquipAvatarStyle(item)}
                              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                                isEquippedShirt
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900 text-white hover:bg-slate-800'
                              }`}
                            >
                              {isEquippedShirt ? 'Đang mặc' : 'Sử dụng'}
                            </button>
                          )}
                          {(item.category === 'desk_decor' || item.deskPlaceable) && (
                            <button
                              type="button"
                              onClick={() => setActiveModal('deskEditor')}
                              className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                            >
                              Đặt lên bàn
                            </button>
                          )}
                          {item.category === 'pets' && (
                            <button
                              type="button"
                              onClick={() => void handleSelectPet(item)}
                              className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                                isEquippedPet
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-orange-600 text-white hover:bg-orange-700'
                              }`}
                            >
                              {isEquippedPet ? 'Đang đi cùng' : 'Dẫn đi cùng'}
                            </button>
                          )}
                          {item.category === 'pet_accessory' && (
                            <button
                              type="button"
                              onClick={() => void handleSelectPetAccessory(item.id)}
                              className="rounded-lg bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                            >
                              Gắn cho Pet
                            </button>
                          )}
                          {item.category === 'gift' && (
                            <span className="text-[11px] font-medium text-slate-500">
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
            <div className="space-y-4" data-testid="pet-manager-panel">
              {/* Active Pet Summary */}
              <div className="rounded-xl border border-orange-200 bg-orange-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-orange-700">
                      Thú cưng đang đồng hành
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-slate-900">
                      {profile.equippedPet
                        ? `${profile.equippedPet.nickname} (${
                            getCatalogItemById(profile.equippedPet.petId)?.nameVi ?? ''
                          })`
                        : 'Chưa chọn thú cưng đi cùng'}
                    </div>
                  </div>
                  {profile.equippedPet && (
                    <button
                      type="button"
                      onClick={() => void equipPet(null)}
                      data-testid="unequip-pet-btn"
                      className="rounded-lg border border-orange-300 bg-white px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100"
                    >
                      Cất vào kho
                    </button>
                  )}
                </div>

                {profile.equippedPet && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={petNicknameInput}
                      maxLength={18}
                      onChange={(e) => setPetNicknameInput(e.target.value)}
                      placeholder="Đặt biệt danh thú cưng..."
                      data-testid="pet-nickname-input"
                      className="w-52 rounded-lg border border-orange-200 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-orange-400"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSavePetNickname()}
                      className="rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700"
                    >
                      Lưu biệt danh
                    </button>
                  </div>
                )}
              </div>

              {/* Owned Pets */}
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Thú cưng đã sở hữu
                </h3>
                {ownedPets.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
                    Bạn chưa sở hữu thú cưng nào. Hãy mua Corgi, Mèo Mướp, Shiba hoặc Vịt Bông trong tab Cửa hàng!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {ownedPets.map(({ item }) => {
                      const active = profile.equippedPet?.petId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void handleSelectPet(item)}
                          data-testid={`equip-pet-${item.id}`}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? 'border-orange-500 bg-orange-50'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <ItemVoxelBadge item={item} />
                          <div>
                            <div className="text-sm font-bold text-slate-900">{item.nameVi}</div>
                            <div className="text-[11px] font-medium text-orange-700">
                              {active ? 'Đang đi theo bạn' : 'Nhấn để dẫn đi'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Owned Accessories */}
              <div>
                <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                  Phụ kiện thú cưng
                </h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSelectPetAccessory(null)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                      profile.equippedPet && !profile.equippedPet.accessoryId
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Không phụ kiện
                  </button>
                  {ownedPetAccessories.map(({ item }) => {
                    const active = profile.equippedPet?.accessoryId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleSelectPetAccessory(item.id)}
                        data-testid={`equip-pet-acc-${item.id}`}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                          active
                            ? 'border-orange-600 bg-orange-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {item.nameVi}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeShopTab === 'history' && (
            <div className="space-y-2" data-testid="transaction-history-list">
              {profile.transactions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                  Chưa có giao dịch nào.
                </div>
              ) : (
                profile.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{tx.labelVi}</div>
                      <div className="text-[11px] text-slate-400">
                        {new Date(tx.createdAt).toLocaleTimeString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        tx.type === 'earn' ? 'text-emerald-700' : 'text-rose-600'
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
      </div>
    </div>
  );
};

export default ShopInventoryModal;
