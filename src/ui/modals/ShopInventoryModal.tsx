import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { ShopTab, useCommerceStore } from '../../modules/commerce';
import {
  InventoryTab,
  useInventoryStore,
  CATALOG_CATEGORY_LABELS_VI,
  ITEM_CATALOG,
  getCatalogItemById,
  getInventoryQuantity,
  ItemVoxelBadge,
  PetManagerTab,
} from '../../modules/inventory';
import { TransactionHistory, useWalletStore } from '../../modules/economy';
import { useQuestsStore } from '../../modules/activities/quests';


import { useIdentityStore } from '../../modules/identity';

import { useNotificationStore } from '../hud/useNotificationStore';
import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';


import type { CatalogCategory, CatalogItem } from '../../kernel/types/inventory';
import { FOCUS_RING } from '../hud/hudTheme';
import { networkAdapter } from '../../world/store/worldBindings';


export const ShopInventoryModal: React.FC = () => {
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);
  const setClothingColorId = useIdentityStore((s) => s.setClothingColorId);
  const setHasGlasses = useIdentityStore((s) => s.setHasGlasses);
  const setHasHeadphones = useIdentityStore((s) => s.setHasHeadphones);
  const clothingColorId = useIdentityStore((s) => s.clothingColorId);
  const hasGlasses = useIdentityStore((s) => s.hasGlasses);
  const hasHeadphones = useIdentityStore((s) => s.hasHeadphones);
  const setActiveModal = useOfficeOverlayStore((s) => s.setActiveModal);

  const walletBalance = useWalletStore((s) => s.walletBalance);
  const transactions = useWalletStore((s) => s.transactions);
  const inventory = useInventoryStore((s) => s.inventory);
  const equippedPet = useInventoryStore((s) => s.equippedPet);
  const activeSeasonalEvent = useQuestsStore((s) => s.activeSeasonalEvent);
  const activeShopTab = useCommerceStore((s) => s.activeShopTab);
  const setActiveShopTab = useCommerceStore((s) => s.setActiveShopTab);
  const purchaseItem = useCommerceStore((s) => s.purchaseItem);
  const equipPet = useInventoryStore((s) => s.equipPet);
  const pushToast = useNotificationStore((s) => s.pushToast);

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

  const handleDrop = async (item: CatalogItem) => {
    setBusyItemId(item.id);
    try {
      const result = await networkAdapter.submitWorldAction?.({ type: 'drop', itemId: item.id });
      if (!result?.ok) pushToast(`Không thể thả ${item.nameVi}.`, 'warning');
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
            <ShopTab
              categoryFilter={categoryFilter}
              setCategoryFilter={setCategoryFilter}
              walletBalance={walletBalance}
              filteredCatalog={filteredCatalog}
              quantityOf={(id) => getInventoryQuantity(inventory, id)}
              activeSeasonalEvent={activeSeasonalEvent}
              busyItemId={busyItemId}
              handleBuy={handleBuy}
              ItemVoxelBadge={ItemVoxelBadge}
              categoryLabels={CATALOG_CATEGORY_LABELS_VI}
            />
          )}

          {activeShopTab === 'inventory' && (
            <InventoryTab
              ownedItems={ownedItems}
              dropItem={networkAdapter.mode === 'multiplayer' ? handleDrop : undefined}
              droppingItemId={busyItemId}
              equippedPet={equippedPet}
              clothingColorId={clothingColorId}
              hasGlasses={hasGlasses}
              hasHeadphones={hasHeadphones}
              openShop={() => setActiveShopTab('shop')}
              openDeskEditor={() => setActiveModal('deskEditor')}
              handleEquipAvatarStyle={handleEquipAvatarStyle}
              handleSelectPetFromInventory={handleSelectPetFromInventory}
              handleSelectPetAccessory={handleSelectPetAccessory}
            />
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
            <TransactionHistory />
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
