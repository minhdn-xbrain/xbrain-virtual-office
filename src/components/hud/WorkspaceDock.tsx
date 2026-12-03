import { useMemo } from 'react';
import {
  Gamepad2,
  LayoutGrid,
  PawPrint,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { DAILY_QUEST_DEFINITIONS } from '../../engine/livingOfficeEngine';
import { getPermissionDeniedReason, hasPermission } from '../../engine/auth/permissionPolicy';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useGameStore } from '../../store/useGameStore';
import { FOCUS_RING, getHudTheme } from './hudTheme';

/**
 * Bottom-Center workspace dock for navigation and quick actions.
 * Fixes Shop vs Pets active tab highlighting and wires dismissible toast notices.
 */
export function WorkspaceDock() {
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const lightingMode = useGameStore((s) => s.lightingMode);
  const sessionUser = useGameStore((s) => s.sessionUser);

  const activeShopTab = useEconomyStore((s) => s.activeShopTab);
  const setActiveShopTab = useEconomyStore((s) => s.setActiveShopTab);
  const setActiveGameTab = useEconomyStore((s) => s.setActiveGameTab);
  const setActiveLivingTab = useEconomyStore((s) => s.setActiveLivingTab);
  const quests = useEconomyStore((s) => s.profile.quests);
  const unlockedAchievements = useEconomyStore((s) => s.profile.unlockedAchievements);
  const claimedAchievements = useEconomyStore((s) => s.profile.claimedAchievements);
  const toasts = useEconomyStore((s) => s.toasts);
  const dismissToast = useEconomyStore((s) => s.dismissToast);
  const recentGiftBurst = useEconomyStore((s) => s.recentGiftBurst);
  const pushToast = useEconomyStore((s) => s.pushToast);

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
          data-testid="v2-toast-container"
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

      {/* Bottom-Center Workspace Dock */}
      <nav
        aria-label="Thanh công cụ không gian làm việc"
        data-testid="workspace-dock"
        className={`pointer-events-auto flex items-center gap-1 rounded-2xl border px-1.5 py-1.5 ${theme.panel}`}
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
      </nav>
    </div>
  );
}
