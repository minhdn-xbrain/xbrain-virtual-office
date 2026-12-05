import { InventoryHotbar } from '../../modules/inventory';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { useAchievementsStore } from '../../modules/activities/achievements';
import { useMinigamesStore } from '../../modules/activities/minigames';
import { useQuestsStore, DAILY_QUEST_DEFINITIONS } from '../../modules/activities/quests';
import { useCommerceStore } from '../../modules/commerce';
import { useIdentityStore, getPermissionDeniedReason, hasPermission } from '../../modules/identity';
import { useGiftsStore } from '../../modules/social';
import { useNotificationStore } from './useNotificationStore';
import { useMemo } from 'react';
import {
  Gamepad2,
  LayoutGrid,
  PawPrint,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';


import { useWorldStore } from '../../world/store/useWorldStore';
import { FOCUS_RING, getHudTheme } from './hudTheme';

/**
 * Bottom-Center workspace dock for navigation and quick actions.
 * Fixes Shop vs Pets active tab highlighting and wires dismissible toast notices.
 */
export function WorkspaceDock() {
  const openDeskShowcase = useOfficeOverlayStore((state) => state.openDeskShowcase);
  const setProfilePopoverOpen = useOfficeOverlayStore((state) => state.setProfilePopoverOpen);
  const activeModal = useOfficeOverlayStore((s) => s.activeModal);
  const setActiveModal = useOfficeOverlayStore((s) => s.setActiveModal);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const sessionUser = useIdentityStore((s) => s.sessionUser);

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

  const canOpenShop = hasPermission(sessionUser, 'shop.purchase');
  const canOpenDesk = hasPermission(sessionUser, 'desk.claim');
  const canManagePets = hasPermission(sessionUser, 'pet.manage');
  const canOpenQuests = hasPermission(sessionUser, 'quest.claim');

  const theme = getHudTheme(lightingMode);

  const totalLivingBadge = useMemo(() => {
    const claimableQuestCount = DAILY_QUEST_DEFINITIONS.filter((q) => {
      const p = quests[q.id];
      return p && !p.claimed && p.progress >= q.target;
    }).length;
    const claimableAchCount = unlockedAchievements.filter(
      (id) => !claimedAchievements.includes(id),
    ).length;
    return claimableQuestCount + claimableAchCount;
  }, [quests, unlockedAchievements, claimedAchievements]);

  // Fixed Shop vs Pets active state separation
  const isShopActive = activeModal === 'shop' && activeShopTab !== 'pets';
  const isPetsActive = activeModal === 'shop' && activeShopTab === 'pets';
  const isGameActive = activeModal === 'gameCenter';
  const isDeskActive = activeModal === 'deskEditor';
  const isLivingActive = activeModal === 'livingOffice';

  return (
    <div className="pointer-events-none flex flex-col items-center gap-1.5">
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

      <nav aria-label="Thanh nhanh" className={`pointer-events-auto rounded-xl border p-1 ${theme.panel}`}>
        <InventoryHotbar openInventory={() => { setActiveShopTab('inventory'); setActiveModal('shop'); }}
          openDesk={() => setActiveModal('deskEditor')} />
      </nav>
      <details className="pointer-events-auto relative text-xs">
        <summary className={`cursor-pointer rounded-lg border px-3 py-1.5 ${theme.panel}`}>Văn phòng</summary>
      <nav
        aria-label="Thanh công cụ không gian làm việc"
        data-testid="workspace-dock"
        className={`pointer-events-auto absolute bottom-full left-1/2 mb-1 flex w-64 -translate-x-1/2 flex-wrap items-center gap-1 rounded-2xl border px-1.5 py-1.5 ${theme.panel}`}
      >
        <button
          type="button"
          data-testid="hud-open-shop-btn"
          aria-pressed={isShopActive}
          aria-disabled={!canOpenShop}
          title={canOpenShop ? 'Mở Cửa hàng' : getPermissionDeniedReason('shop.purchase')}
          onClick={(e) => {
            if (!canOpenShop) {
              pushToast(getPermissionDeniedReason('shop.purchase'), 'info');
              return;
            }
            setActiveShopTab('shop');
            setActiveModal('shop');
            e.currentTarget.blur();
          }}
          className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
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
          onClick={(e) => {
            setActiveGameTab('gomoku');
            setActiveModal('gameCenter');
            e.currentTarget.blur();
          }}
          className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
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
            if (!canOpenDesk) {
              pushToast(getPermissionDeniedReason('desk.claim'), 'info');
              return;
            }
            setActiveModal('deskEditor');
            e.currentTarget.blur();
          }}
          className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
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
            if (!canManagePets) {
              pushToast(getPermissionDeniedReason('pet.manage'), 'info');
              return;
            }
            setActiveShopTab('pets');
            setActiveModal('shop');
            e.currentTarget.blur();
          }}
          className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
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
            if (!canOpenQuests) {
              pushToast(getPermissionDeniedReason('quest.claim'), 'info');
              return;
            }
            setActiveLivingTab('quests');
            setActiveModal('livingOffice');
            e.currentTarget.blur();
          }}
          className={`relative flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
            isLivingActive ? theme.accentActive : theme.buttonIdle
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>Nhiệm vụ</span>
          {totalLivingBadge > 0 && (
            <span
              aria-label={`${totalLivingBadge} phần thưởng sẵn sàng nhận`}
              className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white"
            >
              {totalLivingBadge}
            </span>
          )}
        </button>
        <button type="button" className={`min-h-9 rounded-lg px-2.5 font-semibold ${theme.buttonIdle}`}
          onClick={() => setProfilePopoverOpen(true)}>Hồ sơ</button>
        <button type="button" className={`min-h-9 rounded-lg px-2.5 font-semibold ${theme.buttonIdle}`}
          onClick={() => openDeskShowcase()}>Bàn trưng bày</button>
      </nav>
      </details>
    </div>
  );
}
