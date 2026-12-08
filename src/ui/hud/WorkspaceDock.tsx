import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Gamepad2,
  Grid3X3,
  Hammer,
  LayoutGrid,
  PawPrint,
  ShoppingBag,
  Sparkles,
  Store,
  UserRound,
  X,
} from 'lucide-react';
import { getObjectDefinitionByItemId } from '../../../shared/world/objects';
import { getItemDefinition, InventoryHotbar, useInventoryStore } from '../../modules/inventory';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { useOverlayUiStore } from '../overlay/OverlayManager';
import { useAchievementsStore } from '../../modules/activities/achievements';
import { useMinigamesStore } from '../../modules/activities/minigames';
import { useQuestsStore, DAILY_QUEST_DEFINITIONS } from '../../modules/activities/quests';
import { useCommerceStore } from '../../modules/commerce';
import { useIdentityStore, getPermissionDeniedReason, hasPermission } from '../../modules/identity';
import { useGiftsStore } from '../../modules/social';
import { useBuildModeStore } from '../../world/store/useBuildModeStore';
import { useWorldStore } from '../../world/store/useWorldStore';
import { ContextActionPill } from './ContextActionPill';
import { FOCUS_RING, getHudTheme } from './hudTheme';
import {
  HOTBAR_LABEL_FADE_MS,
  resolveHotbarDisplayLabel,
  resolveSlotItemId,
  type HotbarSlotIndex,
} from './hotbarLogic';
import { useHotbarStore } from './useHotbarStore';
import { useNotificationStore } from './useNotificationStore';

/**
 * Unified Bottom-Center HUD cluster:
 * - Top: Ephemeral notifications (gift burst, dismissible toasts) & "Văn phòng" popover menu (when open)
 * - Contextual: Interaction prompt (ContextActionPill, e.g., "Ngồi xuống [E]")
 * - Ephemeral: Auto-fading short held/hovered item name directly above the dock
 * - Bottom: Single 6-slot Minecraft-style Bottom Dock ([1][2][3][4] | [Văn phòng][Tất cả])
 */
export function WorkspaceDock() {
  const openDeskShowcase = useOfficeOverlayStore((state) => state.openDeskShowcase);
  const setProfilePopoverOpen = useOfficeOverlayStore((state) => state.setProfilePopoverOpen);
  const activeModal = useOfficeOverlayStore((s) => s.activeModal);
  const setActiveModal = useOfficeOverlayStore((s) => s.setActiveModal);
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);

  const officeMenuOpen = useOverlayUiStore((s) => s.officeMenuOpen);
  const setOfficeMenuOpen = useOverlayUiStore((s) => s.setOfficeMenuOpen);

  const lightingMode = useWorldStore((s) => s.lightingMode);
  const heldItem = useWorldStore((s) => s.heldItem);
  const sessionUser = useIdentityStore((s) => s.sessionUser);

  const quickbarItemIds = useInventoryStore((s) => s.quickbarItemIds);
  const inventory = useInventoryStore((s) => s.inventory);
  const catalogRevisions = useInventoryStore((s) => s.catalogRevisions);

  const activeSlot = useHotbarStore((s) => s.activeSlot);
  const labelPulseSeq = useHotbarStore((s) => s.labelPulseSeq);
  const toggleSlot = useHotbarStore((s) => s.toggleSlot);
  const triggerLabelPulse = useHotbarStore((s) => s.triggerLabelPulse);

  const activeShopTab = useCommerceStore((s) => s.activeShopTab);
  const setActiveShopTab = useCommerceStore((s) => s.setActiveShopTab);
  const setActiveGameTab = useMinigamesStore((s) => s.setActiveGameTab);
  const setActiveLivingTab = useQuestsStore((s) => s.setActiveLivingTab);
  const quests = useQuestsStore((s) => s.quests);
  const unlockedAchievements = useAchievementsStore((s) => s.unlockedAchievements);
  const claimedAchievements = useAchievementsStore((s) => s.claimedAchievements);
  const toasts = useNotificationStore((s) => s.toasts);
  const dismissToast = useNotificationStore((s) => s.dismissToast);
  const recentGiftBurst = useGiftsStore((s) => s.recentGiftBurst);
  const pushToast = useNotificationStore((s) => s.pushToast);

  const [hoveredItemName, setHoveredItemName] = useState<string | null>(null);
  const [pulseVisible, setPulseVisible] = useState(false);
  const [lastVisibleLabel, setLastVisibleLabel] = useState<string | null>(null);
  const officeMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const prevHeldItemRef = useRef(heldItem);
  const prevActiveSlotRef = useRef(activeSlot);

  const canOpenShop = hasPermission(sessionUser, 'shop.purchase');
  const canOpenInventory = hasPermission(sessionUser, 'inventory.manage');
  const canOpenDesk = hasPermission(sessionUser, 'desk.claim');
  const canManagePets = hasPermission(sessionUser, 'pet.manage');
  const canOpenQuests = hasPermission(sessionUser, 'quest.claim');

  const theme = getHudTheme(lightingMode);

  // Keep inventory selectedItemId synchronized with the active hotbar slot (click, 1-4, wheel)
  useEffect(() => {
    const slotItemId = resolveSlotItemId(quickbarItemIds, activeSlot);
    const hasQuantity = slotItemId
      ? inventory.some((entry) => entry.itemId === slotItemId && entry.quantity > 0)
      : false;
    const nextSelected = hasQuantity ? slotItemId : null;
    if (useInventoryStore.getState().selectedItemId !== nextSelected) {
      useInventoryStore.setState({ selectedItemId: nextSelected });
    }
  }, [activeSlot, quickbarItemIds, inventory]);

  // Trigger auto-fade label pulse whenever world-held prop (coffee/laptop) is picked up
  useEffect(() => {
    if (heldItem && heldItem !== prevHeldItemRef.current) {
      triggerLabelPulse();
    }
    prevHeldItemRef.current = heldItem;
  }, [heldItem, triggerLabelPulse]);

  // Immediately hide pulse when the user stows/unequips the active slot
  useEffect(() => {
    if (activeSlot === null && prevActiveSlotRef.current !== null) {
      setPulseVisible(false);
    }
    prevActiveSlotRef.current = activeSlot;
  }, [activeSlot]);

  // Auto-fade pulse timer (~2s) on slot switch or item equip
  useEffect(() => {
    if (labelPulseSeq === 0) return;
    setPulseVisible(true);
    const timer = window.setTimeout(() => {
      setPulseVisible(false);
    }, HOTBAR_LABEL_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [labelPulseSeq]);

  const activeSlotItemName = useMemo(() => {
    const slotItemId = resolveSlotItemId(quickbarItemIds, activeSlot);
    if (!slotItemId) return null;
    const quantity = inventory.find((entry) => entry.itemId === slotItemId)?.quantity ?? 0;
    if (quantity <= 0) return null;
    return getItemDefinition(slotItemId, catalogRevisions)?.nameVi ?? null;
  }, [activeSlot, quickbarItemIds, inventory, catalogRevisions]);

  const resolvedLabel = useMemo(
    () =>
      resolveHotbarDisplayLabel({
        hoveredSlotItemName: hoveredItemName,
        activeSlotItemName,
        heldItem,
        isPulseActive: pulseVisible,
      }),
    [hoveredItemName, activeSlotItemName, heldItem, pulseVisible],
  );

  // Retain text briefly while opacity fades out smoothly
  useEffect(() => {
    if (resolvedLabel) {
      setLastVisibleLabel(resolvedLabel);
    }
  }, [resolvedLabel]);

  const totalLivingBadge = useMemo(() => {
    const claimableQuestCount = DAILY_QUEST_DEFINITIONS.filter((q) => {
      const p = quests[q.id];
      return p && !p.claimed && p.progress >= q.target;
    }).length;
    const claimableAchCount = unlockedAchievements.filter((id) => !claimedAchievements.includes(id)).length;
    return claimableQuestCount + claimableAchCount;
  }, [quests, unlockedAchievements, claimedAchievements]);

  const isInventoryActive = activeModal === 'shop' && activeShopTab === 'inventory';
  const isShopActive = activeModal === 'shop' && activeShopTab !== 'pets' && activeShopTab !== 'inventory';
  const isPetsActive = activeModal === 'shop' && activeShopTab === 'pets';
  const isGameActive = activeModal === 'gameCenter';
  const isDeskActive = activeModal === 'deskEditor';
  const isShowcaseActive = activeModal === 'deskShowcase';
  const isLivingActive = activeModal === 'livingOffice';
  const hasOfficeModalActive =
    isShopActive || isPetsActive || isGameActive || isDeskActive || isShowcaseActive || isLivingActive;

  const handleSelectHotbarSlot = (slot: HotbarSlotIndex) => {
    toggleSlot(slot);
  };

  const handleOpenAllInventory = () => {
    setOfficeMenuOpen(false);
    if (isInventoryActive) {
      closeActiveModal();
      return;
    }
    if (!canOpenInventory) {
      pushToast(getPermissionDeniedReason('inventory.manage'), 'info');
      return;
    }
    setActiveShopTab('inventory');
    setActiveModal('shop');
  };

  const tooltipClass = theme.isDark
    ? 'border-slate-600 bg-slate-100 text-slate-900'
    : 'border-[#223042] bg-[#223042] text-white';

  const actionSlotIdleClass = theme.isDark
    ? 'border-slate-600/90 bg-slate-800/85 text-slate-200 hover:border-slate-400 hover:bg-slate-800 hover:text-white'
    : 'border-[#D8BB8E]/80 bg-white/95 text-slate-700 hover:border-[#DF7138]/75 hover:bg-[#EFE7DA] hover:text-slate-950';

  const actionSlotOpenClass = 'border-[#DF7138] bg-[#DF7138] text-white shadow-sm ring-2 ring-[#DF7138]/35';

  const actionSlotSubtleActiveClass = theme.isDark
    ? 'border-[#DF7138]/80 bg-[#DF7138]/20 text-white'
    : 'border-[#DF7138] bg-[#fff1e8] text-[#b44e1d]';

  const showFloatingLabel = Boolean(resolvedLabel) && !officeMenuOpen;

  return (
    <div className="pointer-events-none relative flex flex-col items-center gap-1.5">
      {/* Non-blocking Gift Burst banner */}
      {recentGiftBurst && (
        <div
          role="status"
          className="pointer-events-none rounded-xl border border-pink-300 bg-pink-50 px-3.5 py-1 text-xs font-bold text-pink-900 shadow-md whitespace-nowrap"
          data-testid="gift-burst-banner"
        >
          ♥ Bạn vừa tặng {recentGiftBurst.itemNameVi} cho {recentGiftBurst.toPlayerName}!
        </div>
      )}

      {/* Dismissible Toast Stack */}
      {toasts.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none flex flex-col items-center gap-1"
          data-testid="toast-container"
        >
          {toasts.slice(-2).map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-center gap-2 rounded-xl border px-3 py-1 text-xs font-semibold shadow-md whitespace-nowrap ${
                toast.tone === 'success'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : toast.tone === 'warning'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : theme.isDark
                      ? 'border-slate-600 bg-slate-900 text-slate-50'
                      : 'border-slate-300 bg-white text-slate-900'
              }`}
            >
              <span>{toast.textVi}</span>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismissToast(toast.id)}
                className="rounded p-0.5 opacity-70 transition-opacity hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* "Văn phòng" Floating Navigation Menu — opens cleanly above the dock, never overlapping it */}
      {officeMenuOpen && (
        <nav
          aria-label="Thanh công cụ không gian làm việc"
          data-overlay-id="popover:officeMenu"
          data-testid="workspace-dock"
          className={`pointer-events-auto grid w-[276px] grid-cols-2 gap-1 rounded-2xl border p-1.5 shadow-xl sm:w-[296px] ${theme.panelStrong}`}
        >
          <button
            type="button"
            data-testid="hud-open-shop-btn"
            aria-pressed={isShopActive}
            aria-disabled={!canOpenShop}
            title={canOpenShop ? 'Mở Cửa hàng' : getPermissionDeniedReason('shop.purchase')}
            onClick={(e) => {
              setOfficeMenuOpen(false);
              if (!canOpenShop) {
                pushToast(getPermissionDeniedReason('shop.purchase'), 'info');
                return;
              }
              setActiveShopTab('shop');
              setActiveModal('shop');
              e.currentTarget.blur();
            }}
            className={`flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              isShopActive ? theme.accentActive : theme.buttonIdle
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
            <span>Cửa hàng</span>
          </button>

          <button
            type="button"
            data-testid="hud-open-gamecenter-btn"
            aria-pressed={isGameActive}
            aria-haspopup="dialog"
            onClick={() => {
              setOfficeMenuOpen(false);
              setActiveGameTab('gomoku');
              // The transient Game Center item unmounts; keep its persistent parent as the return target.
              setActiveModal('gameCenter', officeMenuTriggerRef.current ?? undefined);
            }}
            className={`flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              isGameActive ? theme.accentActive : theme.buttonIdle
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5 shrink-0" />
            <span>Game Center</span>
          </button>

          <button
            type="button"
            data-testid="hud-open-mydesk-btn"
            aria-pressed={isDeskActive}
            aria-disabled={!canOpenDesk}
            title={canOpenDesk ? 'Mở Bàn của tôi' : getPermissionDeniedReason('desk.claim')}
            onClick={(e) => {
              setOfficeMenuOpen(false);
              if (!canOpenDesk) {
                pushToast(getPermissionDeniedReason('desk.claim'), 'info');
                return;
              }
              setActiveModal('deskEditor');
              e.currentTarget.blur();
            }}
            className={`flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              isDeskActive ? theme.accentActive : theme.buttonIdle
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
            <span>Bàn của tôi</span>
          </button>

          <button
            type="button"
            data-testid="hud-open-pets-btn"
            aria-pressed={isPetsActive}
            aria-disabled={!canManagePets}
            title={canManagePets ? 'Quản lý thú cưng' : getPermissionDeniedReason('pet.manage')}
            onClick={(e) => {
              setOfficeMenuOpen(false);
              if (!canManagePets) {
                pushToast(getPermissionDeniedReason('pet.manage'), 'info');
                return;
              }
              setActiveShopTab('pets');
              setActiveModal('shop');
              e.currentTarget.blur();
            }}
            className={`flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              isPetsActive ? theme.accentActive : theme.buttonIdle
            }`}
          >
            <PawPrint className="h-3.5 w-3.5 shrink-0" />
            <span>Thú cưng</span>
          </button>

          <button
            type="button"
            data-testid="hud-open-living-btn"
            aria-pressed={isLivingActive}
            aria-disabled={!canOpenQuests}
            title={canOpenQuests ? 'Mở Nhiệm vụ' : getPermissionDeniedReason('quest.claim')}
            onClick={(e) => {
              setOfficeMenuOpen(false);
              if (!canOpenQuests) {
                pushToast(getPermissionDeniedReason('quest.claim'), 'info');
                return;
              }
              setActiveLivingTab('quests');
              setActiveModal('livingOffice');
              e.currentTarget.blur();
            }}
            className={`relative flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              isLivingActive ? theme.accentActive : theme.buttonIdle
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>Nhiệm vụ</span>
            {totalLivingBadge > 0 && (
              <span
                aria-label={`${totalLivingBadge} phần thưởng sẵn sàng nhận`}
                className="ml-auto inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white"
              >
                {totalLivingBadge}
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="hud-open-profile-btn"
            onClick={(e) => {
              // The menu item unmounts; keyboard dismissal must return to its surviving launcher.
              if (e.detail === 0) officeMenuTriggerRef.current?.focus();
              setOfficeMenuOpen(false);
              setProfilePopoverOpen(true);
              if (e.detail !== 0) e.currentTarget.blur();
            }}
            className={`flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${theme.buttonIdle}`}
          >
            <UserRound className="h-3.5 w-3.5 shrink-0" />
            <span>Hồ sơ</span>
          </button>

          <button
            type="button"
            data-testid="hud-open-showcase-btn"
            aria-pressed={isShowcaseActive}
            onClick={(e) => {
              setOfficeMenuOpen(false);
              openDeskShowcase();
              e.currentTarget.blur();
            }}
            className={`flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              isShowcaseActive ? theme.accentActive : theme.buttonIdle
            }`}
          >
            <Store className="h-3.5 w-3.5 shrink-0" />
            <span>Bàn trưng bày</span>
          </button>

          <button
            type="button"
            data-testid="hud-toggle-build-btn"
            onClick={(e) => {
              setOfficeMenuOpen(false);
              const inv = useInventoryStore.getState();
              const preferred =
                inv.selectedItemId && getObjectDefinitionByItemId(inv.selectedItemId, inv.catalogRevisions)
                  ? inv.selectedItemId
                  : (inv.inventory.find(
                      (entry) =>
                        entry.quantity > 0 && Boolean(getObjectDefinitionByItemId(entry.itemId, inv.catalogRevisions)),
                    )?.itemId ?? null);
              useBuildModeStore.getState().toggleBuildMode(preferred);
              e.currentTarget.blur();
            }}
            className={`flex min-h-[36px] items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${theme.buttonIdle}`}
          >
            <Hammer className="h-3.5 w-3.5 shrink-0" />
            <span>Xây dựng (B)</span>
          </button>
        </nav>
      )}

      {/* Contextual Interaction Prompt (e.g., "Ngồi xuống [E]" / "Đứng dậy [E]") */}
      {!officeMenuOpen && <ContextActionPill />}

      {/* Ephemeral Auto-Fade Held/Hovered Item Label directly above the 6-slot dock */}
      <div
        aria-live="polite"
        data-testid="hotbar-item-label"
        data-visible={showFloatingLabel ? 'true' : 'false'}
        className={`pointer-events-none transition-all duration-300 motion-reduce:transition-none ${
          showFloatingLabel ? 'max-h-7 translate-y-0 opacity-100' : 'max-h-0 translate-y-1 overflow-hidden opacity-0'
        }`}
      >
        {lastVisibleLabel && (
          <span
            className={`inline-block rounded-lg px-2.5 py-0.5 text-xs font-semibold tracking-tight shadow-md whitespace-nowrap ${
              theme.isDark
                ? 'bg-slate-950/92 text-slate-50 ring-1 ring-slate-700/80'
                : 'bg-[#223042]/92 text-white ring-1 ring-white/15'
            }`}
          >
            {lastVisibleLabel}
          </span>
        )}
      </div>

      {/* Unified 6-Slot Bottom Dock: Slots 1-4 | Divider | Slot 5 ("Văn phòng") & Slot 6 ("Tất cả") */}
      <nav
        aria-label="Thanh công cụ nhanh"
        data-testid="bottom-dock"
        className={`pointer-events-auto flex items-center gap-1 rounded-2xl border p-1.5 shadow-lg lg:gap-1.5 lg:px-2 lg:py-1.5 ${theme.panel}`}
      >
        {/* Slots 1–4: Quick Item Hotbar */}
        <InventoryHotbar
          activeSlot={activeSlot}
          isDark={theme.isDark}
          onSelectSlot={handleSelectHotbarSlot}
          onHoverItemChange={setHoveredItemName}
          onOpenInventory={handleOpenAllInventory}
        />

        {/* Subtle 1px vertical divider (~60% slot height) */}
        <div
          aria-hidden="true"
          data-testid="bottom-dock-divider"
          className={`mx-0.5 h-6 w-px shrink-0 lg:h-[26px] ${theme.isDark ? 'bg-slate-500/40' : 'bg-slate-400/35'}`}
        />

        {/* Slot 5: "Văn phòng" icon-only toggle matching hotbar slot dimensions */}
        <div className="group relative flex items-center">
          <button
            type="button"
            ref={officeMenuTriggerRef}
            data-testid="dock-office-menu-btn"
            data-overlay-trigger="popover:officeMenu"
            aria-label="Văn phòng"
            aria-expanded={officeMenuOpen}
            aria-haspopup="menu"
            onClick={(e) => {
              setOfficeMenuOpen(!officeMenuOpen, e.currentTarget);
              e.currentTarget.blur();
            }}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-150 lg:h-11 lg:w-11 ${FOCUS_RING} ${
              officeMenuOpen
                ? actionSlotOpenClass
                : hasOfficeModalActive
                  ? actionSlotSubtleActiveClass
                  : actionSlotIdleClass
            }`}
          >
            <Building2 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            {totalLivingBadge > 0 && (
              <span
                aria-label={`${totalLivingBadge} phần thưởng sẵn sàng nhận`}
                className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white shadow-sm"
              >
                {totalLivingBadge}
              </span>
            )}
          </button>

          {!officeMenuOpen && (
            <span
              role="tooltip"
              className={`pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 translate-y-0.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap opacity-0 shadow-md transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 ${tooltipClass}`}
            >
              Văn phòng
            </span>
          )}
        </div>

        {/* Slot 6: "Tất cả" (Full Inventory) icon-only toggle matching hotbar slot dimensions */}
        <div className="group relative flex items-center">
          <button
            type="button"
            data-testid="dock-all-items-btn"
            aria-label="Tất cả"
            aria-pressed={isInventoryActive}
            onClick={handleOpenAllInventory}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-150 lg:h-11 lg:w-11 ${FOCUS_RING} ${
              isInventoryActive ? actionSlotOpenClass : actionSlotIdleClass
            }`}
          >
            <Grid3X3 className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
          </button>

          <span
            role="tooltip"
            className={`pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 -translate-x-1/2 translate-y-0.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap opacity-0 shadow-md transition-all duration-150 group-hover:translate-y-0 group-hover:opacity-100 group-focus-within:translate-y-0 group-focus-within:opacity-100 ${tooltipClass}`}
          >
            Tất cả
          </span>
        </div>
      </nav>
    </div>
  );
}
