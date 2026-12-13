import type { AssetGiftSelection } from '../../kernel/types/assetGift';
import type { InventoryAsset } from '../../kernel/types/inventoryAsset';
import { AvatarPreviewSvg } from '../shared/AvatarPreviewSvg';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { getAchievementDefinition, useAchievementsStore } from '../../modules/activities/achievements';
import {
  CollectionBook,
  CollectionShowcase,
  MarketplaceTab,
  ShopOffersPanel,
  ShopOrderHistory,
  ShopTab,
  useCommerceStore,
} from '../../modules/commerce';
import {
  InventoryTab,
  CraftingTab,
  useInventoryStore,
  CATALOG_CATEGORY_LABELS_VI,
  getItemDefinition,
  officeCatalog,
  getInventoryQuantity,
  ItemVoxelBadge,
  PetManagerTab,
} from '../../modules/inventory';
import { GiftCenter } from '../../modules/social';
import { authAdapter } from '../../app/authAdapter';
import { officeBusinessTime } from '../../app/officeBusinessClock';
import { getManualCloudflareSnapshotRefresh, refreshOfficeSession } from '../../app/officeSession';
import { runtimeMode } from '../../app/runtimeMode';
import { AvatarLoadoutPanel, useCustomizationStore } from '../../modules/customization';
import type { AvatarCosmeticSlot } from '../../kernel/types/customization';
import { TransactionHistory, useWalletStore } from '../../modules/economy';
import { useQuestsStore } from '../../modules/activities/quests';

import { hasPermission, useIdentityStore } from '../../modules/identity';

import { useNotificationStore } from '../hud/useNotificationStore';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, Gift, Hammer, History, Package, PawPrint, ShoppingBag, Store, X } from 'lucide-react';

import type { CatalogCategory, CatalogItem } from '../../kernel/types/inventory';
import { FOCUS_RING } from '../hud/hudTheme';
import { useModalTabFocus } from '../overlay/useModalTabFocus';
import { moveListFocus } from '../shared/moveListFocus';
import { overlayManager } from '../overlay/OverlayManager';
import { PortalMenu, type PortalMenuItem } from '../shared/PortalMenu';
import { networkAdapter } from '../../world/store/worldBindings';

const SHOP_DESTINATION_META = {
  inventory: {
    title: 'Kho đồ cá nhân',
    subtitle: 'Quản lý vật phẩm sở hữu, thanh nhanh 1–4, trang phục và đồ trang trí bàn',
  },
  shop: {
    title: 'Cửa hàng Văn phòng',
    subtitle: 'Xem trước 3D trực tiếp và mua sắm đồ trang trí, thú cưng, phụ kiện bằng Office Coins (OC)',
  },
  pets: {
    title: 'Quản lý Thú cưng',
    subtitle: 'Chọn bạn đồng hành, đổi biệt danh và gắn phụ kiện voxel đồng bộ 3D',
  },
  collections: {
    title: 'Sổ sưu tầm & Trưng bày',
    subtitle: 'Theo dõi tiến độ bộ sưu tập, nhận thưởng mốc và chọn tủ trưng bày cá nhân',
  },
  crafting: {
    title: 'Xưởng Chế tạo',
    subtitle: 'Kết hợp vật phẩm sở hữu để tạo các vật phẩm sưu tầm đặc biệt',
  },
  gifts: {
    title: 'Hộp quà đồng nghiệp',
    subtitle: 'Gửi quà, trao đổi vật phẩm hai chiều và nhận quà từ đồng nghiệp',
  },
  market: {
    title: 'Chợ giao dịch',
    subtitle: 'Đăng bán và tìm mua vật phẩm từ đồng nghiệp trong văn phòng',
  },
  history: {
    title: 'Lịch sử đơn hàng & Office Coins',
    subtitle: 'Tra cứu các giao dịch cửa hàng và biến động số dư OC của bạn',
  },
} as const;

const SECONDARY_TOOL_LABELS = {
  collections: 'Sổ sưu tầm',
  crafting: 'Chế tạo',
  gifts: 'Hộp quà',
  market: 'Chợ',
  history: 'Lịch sử giao dịch',
} as const;

function CommerceHistory() {
  const orders = useCommerceStore((state) => state.recentShopOrders);
  const receiptSection = useRef<HTMLDivElement>(null);
  return (
    <div className="space-y-4" ref={receiptSection}>
      <ShopOrderHistory orders={orders} />
      <TransactionHistory
        receiptAction={(transaction) => {
          if (
            transaction.source !== 'shop_purchase' ||
            !orders.some((order) => order.id === transaction.idempotencyKey)
          ) {
            return undefined;
          }
          return () => {
            const summary = receiptSection.current?.querySelector<HTMLElement>(
              `[data-shop-receipt="${CSS.escape(transaction.idempotencyKey)}"]`,
            );
            if (summary?.parentElement instanceof HTMLDetailsElement) {
              summary.parentElement.open = true;
              summary.focus();
            }
          };
        }}
      />
    </div>
  );
}

const giftDirectory = async () =>
  authAdapter.listGiftRecipients
    ? authAdapter.listGiftRecipients()
    : (await authAdapter.listEmployees())
        .filter((row) => row.accountType === 'employee')
        .map(({ id, displayName }) => ({ id, displayName }));

const offerBusinessNow = () => officeBusinessTime().now;

export const ShopInventoryModal: React.FC = () => {
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headerCloseRef = useRef<HTMLButtonElement>(null);
  const backdropPressRef = useRef(false);
  useModalTabFocus('modal:shop', dialogRef);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const opener = document.activeElement;
    dialog.showModal();
    headerCloseRef.current?.focus({ preventScroll: true });

    return () => {
      dialog.close();
      if (useOfficeOverlayStore.getState().activeModal) return;
      if (opener instanceof HTMLElement && opener.isConnected && opener !== document.body) {
        opener.focus({ preventScroll: true });
        if (document.activeElement === opener) return;
      }
      // The Shop and Pets items disappear when the Office menu closes.
      document.querySelector<HTMLElement>('[data-testid="dock-office-menu-btn"]')?.focus({ preventScroll: true });
    };
  }, []);

  const avatarCosmetics = useCustomizationStore((s) => s.avatarCosmetics);
  const setAvatarCosmetic = useCustomizationStore((s) => s.setAvatarCosmetic);
  const avatarPresetId = useIdentityStore((s) => s.avatarPresetId);
  const appearance = useIdentityStore((s) => s.clothingColorId);
  const glasses = useIdentityStore((s) => s.hasGlasses);
  const headphones = useIdentityStore((s) => s.hasHeadphones);
  const setActiveModal = useOfficeOverlayStore((s) => s.setActiveModal);

  const deskLayouts = useCustomizationStore((s) => s.deskLayouts);
  const walletBalance = useWalletStore((s) => s.walletBalance);
  const inventory = useInventoryStore((s) => s.inventory);
  const inventoryAssets = useInventoryStore((s) => s.inventoryAssets);
  const reservations = useInventoryStore((s) => s.reservations);
  const badgeIds = useAchievementsStore((s) => s.unlockedAchievements);
  const revisions = useInventoryStore((s) => s.catalogRevisions);
  const catalog = useMemo(() => officeCatalog(revisions), [revisions]);
  const shopCatalog = useMemo(() => catalog.filter((item) => item.capabilities.shop), [catalog]);
  const equippedPet = useInventoryStore((s) => s.equippedPet);
  const protectedCatalogItemIds = useInventoryStore((s) => s.protectedCatalogItemIds);
  const activeSeasonalEvent = useQuestsStore((s) => s.activeSeasonalEvent);
  const activeShopTab = useCommerceStore((s) => s.activeShopTab);
  const setActiveShopTab = useCommerceStore((s) => s.setActiveShopTab);
  const purchaseItem = useCommerceStore((s) => s.purchaseItem);
  const purchaseCart = useCommerceStore((s) => s.purchaseCart);
  const sessionUser = useIdentityStore((s) => s.sessionUser);
  const canPurchase = sessionUser?.accountType === 'employee' && hasPermission(sessionUser, 'shop.purchase');
  const claimedCollections = useCommerceStore((s) => s.claimedCollectionIds);
  const wishlistItemIds = useCommerceStore((s) => s.wishlistItemIds);
  const setWishlistItem = useCommerceStore((s) => s.setWishlistItem);
  const equipPet = useInventoryStore((s) => s.equipPet);
  const pushToast = useNotificationStore((s) => s.pushToast);

  const [collectionShopQuery, setCollectionShopQuery] = useState('');
  const [shopVisited, setShopVisited] = useState(false);
  const [inventoryVisited, setInventoryVisited] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | CatalogCategory>('all');
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [inventoryGift, setInventoryGift] = useState<AssetGiftSelection>();
  const [marketSelection, setMarketSelection] = useState<string>();
  const [shopGift, setShopGift] = useState<{ itemId: string; quantity: number }>();

  const filteredCatalog = useMemo(() => {
    const base = shopCatalog;
    if (activeSeasonalEvent !== 'normal') {
      return [...base].sort((a, b) => {
        const aMatch = a.seasonalEventId === activeSeasonalEvent ? 1 : 0;
        const bMatch = b.seasonalEventId === activeSeasonalEvent ? 1 : 0;
        return bMatch - aMatch;
      });
    }
    return base;
  }, [activeSeasonalEvent, shopCatalog]);

  const ownedItems = useMemo(() => {
    return inventory
      .map((entry) => {
        const item = getItemDefinition(entry.itemId, revisions);
        return item ? { entry, item } : null;
      })
      .filter((x) => x !== null);
  }, [inventory, revisions]);

  const ownedPets = useMemo(() => ownedItems.filter((x) => x.item.category === 'pets'), [ownedItems]);
  const ownedPetAccessories = useMemo(
    () => ownedItems.filter((x) => x.item.category === 'pet_accessory'),
    [ownedItems],
  );

  useEffect(() => {
    if (activeShopTab === 'shop') setShopVisited(true);
    if (activeShopTab === 'inventory') setInventoryVisited(true);
  }, [activeShopTab]);

  const selectDestination = (tab: typeof activeShopTab) => {
    setShopGift(undefined);
    setInventoryGift(undefined);
    setMarketSelection(undefined);
    setActiveShopTab(tab);
  };

  const destinationMeta = SHOP_DESTINATION_META[activeShopTab];
  const isPrimaryTab = (['inventory', 'shop', 'pets', 'gifts', 'market'] as const).some((id) => id === activeShopTab);
  const activeSecondaryLabel = !isPrimaryTab
    ? SECONDARY_TOOL_LABELS[activeShopTab as keyof typeof SECONDARY_TOOL_LABELS]
    : null;

  const secondaryToolItems: PortalMenuItem[] = [
    {
      id: 'collections',
      label: 'Sổ sưu tầm',
      icon: <BookOpen className="h-3.5 w-3.5" />,
      active: activeShopTab === 'collections',
      testId: 'shop-tool-collections',
      onSelect: () => selectDestination('collections'),
    },
    {
      id: 'crafting',
      label: 'Chế tạo',
      icon: <Hammer className="h-3.5 w-3.5" />,
      active: activeShopTab === 'crafting',
      testId: 'shop-tool-crafting',
      onSelect: () => selectDestination('crafting'),
    },
    {
      id: 'history',
      label: 'Lịch sử giao dịch',
      icon: <History className="h-3.5 w-3.5" />,
      active: activeShopTab === 'history',
      testId: 'shop-tool-history',
      onSelect: () => selectDestination('history'),
    },
  ];

  const handleBuy = async (item: CatalogItem, quantity = 1) => {
    setBusyItemId(item.id);
    try {
      await purchaseItem(item.id, undefined, quantity, item.price);
    } finally {
      setBusyItemId(null);
    }
  };

  const handleDrop = async (item: CatalogItem, asset?: InventoryAsset) => {
    if (protectedCatalogItemIds.includes(item.id)) {
      pushToast('Vật phẩm đang được bảo vệ. Hãy bỏ bảo vệ trước khi thả.', 'warning');
      return;
    }
    setBusyItemId(item.id);
    try {
      const result = await networkAdapter.submitWorldAction?.({
        type: 'drop',
        itemId: item.id,
        instance: asset ? { assetId: asset.assetId, expectedLevel: asset.enhancement } : undefined,
      });
      if (!result?.ok) pushToast(`Không thể thả ${item.nameVi}.`, 'warning');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleEquipAvatarStyle = async (item: CatalogItem, slot: AvatarCosmeticSlot) => {
    setBusyItemId(item.id);
    try {
      const itemId = avatarCosmetics[slot] === item.id ? null : item.id;
      const result = await setAvatarCosmetic({ itemId, slot });
      if (result?.ok) pushToast(itemId ? `Đã trang bị ${item.nameVi}.` : `Đã tháo ${item.nameVi}.`, 'success');
    } finally {
      setBusyItemId(null);
    }
  };

  const handleSelectPetFromInventory = async (petItem: CatalogItem, assetId?: string) => {
    const nextNick = equippedPet?.petId === petItem.id ? equippedPet.nickname : petItem.nameVi;
    await equipPet({
      petId: petItem.id,
      petAssetId: assetId,
      accessoryId: equippedPet?.accessoryId ?? null,
      nickname: nextNick,
    });
  };

  const handleSelectPetAccessory = async (accessoryId: string | null, assetId?: string) => {
    if (!equippedPet) {
      pushToast('Hãy chọn 1 thú cưng đang dẫn đi trước khi gắn phụ kiện.', 'warning');
      return;
    }
    await equipPet({
      ...equippedPet,
      accessoryId,
      accessoryAssetId: assetId ?? (accessoryId === equippedPet.accessoryId ? equippedPet.accessoryAssetId : undefined),
    });
  };

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby="shop-modal-title"
      className="pointer-events-auto fixed inset-0 m-0 h-full max-h-none w-full max-w-none items-center justify-center bg-transparent p-3 backdrop:bg-slate-950/55 open:flex sm:p-4"
      data-overlay-id="modal:shop"
      data-testid="shop-inventory-modal"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        const topmost = overlayManager.getTopmostOverlay();
        if (!topmost || topmost.id === 'modal:shop') closeActiveModal();
      }}
      onKeyDown={(e) => {
        if (e.defaultPrevented || !(e.target instanceof Element) || e.target.closest('dialog') !== e.currentTarget) {
          return;
        }
        // The input bridge handles ordinary Escape as a single-layer dismissal.
        if (e.key === 'Escape' && e.repeat) e.preventDefault();
      }}
      onPointerDown={(e) => {
        const topmost = overlayManager.getTopmostOverlay();
        backdropPressRef.current = e.target === e.currentTarget && (!topmost || topmost.id === 'modal:shop');
      }}
      onClick={(e) => {
        if (backdropPressRef.current && e.target === e.currentTarget) closeActiveModal();
        backdropPressRef.current = false;
      }}
    >
      <div
        className={`flex w-full flex-col overflow-hidden rounded-2xl border border-office-border bg-office-surface shadow-2xl ${
          activeShopTab === 'shop' || activeShopTab === 'inventory'
            ? 'h-[90vh] max-h-[90vh] max-w-6xl'
            : 'max-h-[86vh] max-w-4xl'
        }`}
      >
        {/* Dynamic Header reflecting active destination */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#e8e1d5] bg-white px-5 py-3">
          <div className="min-w-0">
            <h2 id="shop-modal-title" className="text-base font-bold text-slate-900">
              {destinationMeta.title}
            </h2>
            <p className="text-xs text-slate-600">{destinationMeta.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <div
              className="flex min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1 text-sm font-bold text-amber-900 tabular-nums"
              data-testid="shop-wallet-balance"
            >
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
              <span>{walletBalance.toLocaleString('vi-VN')} OC</span>
            </div>
            <button
              ref={headerCloseRef}
              type="button"
              onClick={closeActiveModal}
              data-testid="close-shop-modal-btn"
              aria-label={`Đóng ${destinationMeta.title}`}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Primary destinations and less frequent tools */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e8e1d5] bg-white px-5 py-2">
          <div
            role="tablist"
            aria-label="Các mục chính cửa hàng và kho đồ"
            onKeyDown={(event) => moveListFocus(event, 'button[role="tab"]', 'horizontal')}
            className="flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                { id: 'inventory', label: `Kho đồ (${ownedItems.length})`, icon: Package },
                { id: 'shop', label: `Cửa hàng (${shopCatalog.length})`, icon: ShoppingBag },
                { id: 'pets', label: `Thú cưng (${ownedPets.length})`, icon: PawPrint },
                { id: 'gifts', label: 'Hộp quà', icon: Gift },
                { id: 'market', label: 'Chợ giao dịch', icon: Store },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const selected = activeShopTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`shop-tab-trigger-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected || (!isPrimaryTab && tab.id === 'inventory') ? 0 : -1}
                  aria-controls={`shop-panel-${tab.id}`}
                  onClick={() => selectDestination(tab.id)}
                  data-testid={tab.id === 'gifts' || tab.id === 'market' ? `shop-tool-${tab.id}` : `shop-tab-${tab.id}`}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                    selected ? 'bg-office-ink text-white shadow-xs' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
          <PortalMenu
            align="left"
            triggerLabel="Tiện ích mở rộng"
            triggerTestId="shop-secondary-tools-trigger"
            menuLabel="Tiện ích kho đồ và giao dịch"
            menuTestId="shop-secondary-tools-menu"
            items={secondaryToolItems}
            triggerClassName={`inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
              activeSecondaryLabel
                ? 'border-[#223042] bg-office-ink text-white shadow-xs'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
            triggerContent={
              <>
                <span>{activeSecondaryLabel ?? 'Tiện ích khác'}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
              </>
            }
          />
        </div>

        {/* Keep the inactive tab targets in the DOM so every aria-controls reference resolves. */}
        {(['shop', 'inventory', 'pets', 'gifts', 'market'] as const)
          .filter((id) => id !== activeShopTab)
          .map((id) => (
            <div key={id} id={`shop-panel-${id}`} role="tabpanel" aria-labelledby={`shop-tab-trigger-${id}`} hidden />
          ))}
        <div
          id={`shop-panel-${activeShopTab}`}
          role={isPrimaryTab ? 'tabpanel' : 'region'}
          aria-labelledby={isPrimaryTab ? `shop-tab-trigger-${activeShopTab}` : 'shop-modal-title'}
          className={
            activeShopTab === 'shop' || activeShopTab === 'inventory'
              ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
              : 'flex-1 overflow-y-auto p-5'
          }
        >
          {(activeShopTab === 'shop' || shopVisited) && (
            <div hidden={activeShopTab !== 'shop'} className="flex min-h-0 flex-1 flex-col">
              <ShopTab
                active={activeShopTab === 'shop'}
                key={`catalog-${sessionUser?.id}`}
                offersPanel={
                  <ShopOffersPanel
                    key={`offers-${sessionUser?.id}`}
                    catalog={catalog}
                    canBuy={canPurchase}
                    walletBalance={walletBalance}
                    businessNow={offerBusinessNow}
                    timeZone={officeBusinessTime().timeZone}
                    activeEvent={activeSeasonalEvent}
                    canGift={canPurchase && hasPermission(sessionUser, 'gift.send')}
                    canAdmin={false}
                    refresh={refreshOfficeSession}
                  />
                }
                refreshCatalog={getManualCloudflareSnapshotRefresh(sessionUser?.id)}
                initialQuery={collectionShopQuery}
                avatarPresetId={avatarPresetId}
                buyAsGift={
                  canPurchase && hasPermission(sessionUser, 'gift.send')
                    ? (itemId, quantity) => {
                        setShopGift({ itemId, quantity });
                        setActiveShopTab('gifts');
                      }
                    : undefined
                }
                recoveryScope={
                  sessionUser?.accountType === 'employee'
                    ? { actorId: sessionUser.id, runtime: runtimeMode }
                    : undefined
                }
                canPurchase={canPurchase}
                purchaseCart={purchaseCart}
                categoryFilter={categoryFilter}
                setCategoryFilter={setCategoryFilter}
                walletBalance={walletBalance}
                shopCatalog={shopCatalog}
                filteredCatalog={filteredCatalog}
                quantityOf={(id) => getInventoryQuantity(inventory, id)}
                activeSeasonalEvent={activeSeasonalEvent}
                busyItemId={busyItemId}
                handleBuy={handleBuy}
                wishlistItemIds={wishlistItemIds}
                setWishlistItem={setWishlistItem}
                equippedItemIds={
                  new Set(
                    [equippedPet?.petId, equippedPet?.accessoryId, ...Object.values(avatarCosmetics)].filter(
                      (id): id is string => Boolean(id),
                    ),
                  )
                }
                ItemVoxelBadge={ItemVoxelBadge}
                categoryLabels={CATALOG_CATEGORY_LABELS_VI}
              />
            </div>
          )}

          {(activeShopTab === 'inventory' || inventoryVisited) && (
            <div hidden={activeShopTab !== 'inventory'} className="flex min-h-0 flex-1 flex-col">
              <InventoryTab
                active={activeShopTab === 'inventory'}
                key={`inventory-${sessionUser?.id}`}
                avatarPresetId={avatarPresetId}
                refreshInventory={getManualCloudflareSnapshotRefresh(sessionUser?.id)}
                character={
                  <>
                    <AvatarPreviewSvg
                      presetId={avatarPresetId}
                      clothingColorId={
                        getItemDefinition(avatarCosmetics.shirt ?? '', revisions)?.avatarStylePayload
                          ?.clothingColorId ?? appearance
                      }
                      hasGlasses={Boolean(avatarCosmetics.glasses) || glasses}
                      hasHeadphones={Boolean(avatarCosmetics.headphones) || headphones}
                      size={72}
                    />
                    {equippedPet && <p className="text-xs font-medium text-slate-600">{equippedPet.nickname}</p>}
                    {sessionUser?.accountType === 'employee' && hasPermission(sessionUser, 'inventory.manage') && (
                      <AvatarLoadoutPanel itemName={(id) => getItemDefinition(id, revisions)?.nameVi ?? id} />
                    )}
                  </>
                }
                openGifts={(itemId, asset) => {
                  setShopGift(undefined);
                  setInventoryGift({
                    itemId,
                    quantity: 1,
                    instance: asset ? { assetId: asset.assetId, expectedLevel: asset.enhancement } : undefined,
                  });
                  setActiveShopTab('gifts');
                }}
                openMarket={(itemId, asset) => {
                  setMarketSelection(asset ? `instance:${asset.assetId}` : `stack:${itemId}`);
                  setActiveShopTab('market');
                }}
                ownedItems={ownedItems}
                walletBalance={walletBalance}
                usedQuantity={(itemId) =>
                  Number(equippedPet?.petId === itemId || equippedPet?.accessoryId === itemId) +
                  Object.values(deskLayouts)
                    .filter((layout) => layout.ownerId === sessionUser?.id)
                    .flatMap((layout) => Object.values(layout.slots))
                    .filter((id) => id === itemId).length
                }
                dropItem={networkAdapter.mode === 'multiplayer' ? handleDrop : undefined}
                droppingItemId={busyItemId}
                equippedPet={equippedPet}
                avatarCosmetics={avatarCosmetics}
                openShop={() => setActiveShopTab('shop')}
                openDeskEditor={() => setActiveModal('deskEditor')}
                handleEquipAvatarStyle={handleEquipAvatarStyle}
                handleSelectPetFromInventory={handleSelectPetFromInventory}
                handleSelectPetAccessory={handleSelectPetAccessory}
              />
            </div>
          )}

          {activeShopTab === 'pets' && (
            <PetManagerTab
              equippedPet={equippedPet}
              assets={inventoryAssets}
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

          {activeShopTab === 'crafting' && (
            <CraftingTab
              key={`crafting-${sessionUser?.id}`}
              walletBalance={walletBalance}
              claimedCollections={claimedCollections}
              canCraft={sessionUser?.accountType === 'employee' && hasPermission(sessionUser, 'inventory.manage')}
            />
          )}

          {activeShopTab === 'collections' && (
            <div className="space-y-3" key={`collections-${sessionUser?.id}`}>
              <CollectionBook
                activeEvent={activeSeasonalEvent}
                collectionItems={(id) =>
                  catalog.filter((item) => item.collectionIds?.includes(id)).map((item) => item.id)
                }
                inventory={inventory}
                findItem={(id) => getItemDefinition(id, revisions)}
                findInShop={(item) => {
                  setCollectionShopQuery(item.nameVi);
                  setCategoryFilter('all');
                  setActiveShopTab('shop');
                }}
                canClaim={
                  sessionUser?.accountType === 'employee' &&
                  hasPermission(sessionUser, 'inventory.manage') &&
                  hasPermission(sessionUser, 'economy.earn')
                }
              />
              <details className="rounded-xl border border-office-border bg-office-surface p-3">
                <summary className="cursor-pointer text-sm font-semibold text-office-ink">
                  Tủ trưng bày công khai
                </summary>
                <div className="mt-3">
                  <CollectionShowcase
                    actorId={sessionUser?.id}
                    canEdit={sessionUser?.accountType === 'employee' && hasPermission(sessionUser, 'inventory.manage')}
                    assets={inventoryAssets}
                    badgeIds={badgeIds}
                    badgeLabel={(id) => getAchievementDefinition(id)?.badgeLabelVi ?? id}
                    findItem={(id) => getItemDefinition(id, revisions)}
                    refresh={refreshOfficeSession}
                  />
                </div>
              </details>
            </div>
          )}

          {activeShopTab === 'gifts' && (
            <GiftCenter
              key={`gifts-${sessionUser?.id}`}
              actorId={sessionUser?.id}
              canSend={sessionUser?.accountType === 'employee' && hasPermission(sessionUser, 'gift.send')}
              canManage={sessionUser?.accountType === 'employee' && hasPermission(sessionUser, 'inventory.manage')}
              canBuy={canPurchase}
              walletBalance={walletBalance}
              catalog={catalog}
              inventory={inventory}
              inventoryAssets={inventoryAssets}
              protectedIds={protectedCatalogItemIds}
              refresh={refreshOfficeSession}
              listEmployees={giftDirectory}
              shopGift={shopGift}
              inventoryGift={inventoryGift}
              businessNow={offerBusinessNow}
              reservations={reservations}
            />
          )}

          {activeShopTab === 'market' && (
            <MarketplaceTab
              initialSelection={marketSelection}
              key={`market-${sessionUser?.id}`}
              actorId={sessionUser?.id}
              catalog={catalog}
              inventory={inventory}
              inventoryAssets={inventoryAssets}
              protectedIds={protectedCatalogItemIds}
              walletBalance={walletBalance}
              reservations={reservations}
              canBuy={canPurchase}
              refresh={refreshOfficeSession}
              businessNow={offerBusinessNow}
              categoryLabels={CATALOG_CATEGORY_LABELS_VI}
              canManage={sessionUser?.accountType === 'employee' && hasPermission(sessionUser, 'inventory.manage')}
            />
          )}

          {activeShopTab === 'history' && <CommerceHistory />}
        </div>
      </div>
    </dialog>
  );
};

export default ShopInventoryModal;
