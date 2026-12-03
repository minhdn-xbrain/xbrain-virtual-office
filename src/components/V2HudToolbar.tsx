import React, { useMemo } from 'react';
import { GRAPHICS_QUALITY_ORDER } from '../engine/graphicsSettings';
import { DAILY_QUEST_DEFINITIONS, getSeasonalEventDefinition } from '../engine/livingOfficeEngine';
import { useEconomyStore } from '../store/useEconomyStore';
import { useGameStore } from '../store/useGameStore';
import type { GraphicsQuality } from '../types/v2';
import { FOCUS_RING, getHudTheme } from './hud/hudTheme';

/**
 * Compact, uncluttered V2 HUD toolbar anchored cleanly below the top row
 * with granular Zustand selectors, overtime-aware contrast, >=36px hit targets,
 * and non-blocking bottom-center toast notices.
 */
export const V2HudToolbar: React.FC = () => {
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const activeModal = useGameStore((s) => s.activeModal);
  const lightingMode = useGameStore((s) => s.lightingMode);

  const walletBalance = useEconomyStore((s) => s.profile.walletBalance);
  const quests = useEconomyStore((s) => s.profile.quests);
  const unlockedAchievements = useEconomyStore((s) => s.profile.unlockedAchievements);
  const claimedAchievements = useEconomyStore((s) => s.profile.claimedAchievements);
  const activeSeasonalEvent = useEconomyStore((s) => s.world.activeSeasonalEvent);
  const graphicsQuality = useEconomyStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useEconomyStore((s) => s.setGraphicsQuality);
  const setActiveShopTab = useEconomyStore((s) => s.setActiveShopTab);
  const setActiveGameTab = useEconomyStore((s) => s.setActiveGameTab);
  const setActiveLivingTab = useEconomyStore((s) => s.setActiveLivingTab);
  const toasts = useEconomyStore((s) => s.toasts);
  const recentGiftBurst = useEconomyStore((s) => s.recentGiftBurst);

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

  const seasonalDef = useMemo(
    () => getSeasonalEventDefinition(activeSeasonalEvent),
    [activeSeasonalEvent],
  );

  return (
    <>
      {/* Sub-header Compact V2 Bar positioned cleanly below top row on both 1280x720 and 1440x900 */}
      <div className="pointer-events-none fixed left-1/2 top-[58px] z-[15] flex -translate-x-1/2 flex-col items-center gap-1.5 sm:top-[62px]">
        <nav
          aria-label="Thanh công cụ tính năng văn phòng"
          className={`pointer-events-auto flex items-center gap-1 rounded-xl border px-2 py-1 ${theme.panel}`}
          data-testid="v2-hud-toolbar"
        >
          {/* Office Coins Wallet Button */}
          <button
            type="button"
            onClick={(e) => {
              setActiveShopTab('history');
              setActiveModal('shop');
              e.currentTarget.blur();
            }}
            data-testid="hud-coin-pill"
            title="Ví Office Coins (OC) — Xem lịch sử giao dịch"
            className={`flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-extrabold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              theme.isDark
                ? 'border-amber-500/60 bg-amber-950/80 text-amber-200 hover:bg-amber-900/80'
                : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-amber-400" />
            <span className="font-mono-num">{walletBalance.toLocaleString('vi-VN')} OC</span>
          </button>

          <div className={`h-4 w-px ${theme.dividerBar}`} aria-hidden="true" />

          {/* Cửa hàng */}
          <button
            type="button"
            onClick={(e) => {
              setActiveShopTab('shop');
              setActiveModal('shop');
              e.currentTarget.blur();
            }}
            data-testid="hud-open-shop-btn"
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              activeModal === 'shop' ? theme.buttonActive : theme.buttonIdle
            }`}
          >
            Cửa hàng
          </button>

          {/* Trung tâm Game */}
          <button
            type="button"
            onClick={(e) => {
              setActiveGameTab('gomoku');
              setActiveModal('gameCenter');
              e.currentTarget.blur();
            }}
            data-testid="hud-open-gamecenter-btn"
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              activeModal === 'gameCenter' ? theme.buttonActive : theme.buttonIdle
            }`}
          >
            Trung tâm Game
          </button>

          {/* Bàn của tôi */}
          <button
            type="button"
            onClick={(e) => {
              setActiveModal('deskEditor');
              e.currentTarget.blur();
            }}
            data-testid="hud-open-mydesk-btn"
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              activeModal === 'deskEditor' ? theme.buttonActive : theme.buttonIdle
            }`}
          >
            Bàn của tôi
          </button>

          {/* Thú cưng */}
          <button
            type="button"
            onClick={(e) => {
              setActiveShopTab('pets');
              setActiveModal('shop');
              e.currentTarget.blur();
            }}
            data-testid="hud-open-pets-btn"
            className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${theme.buttonIdle}`}
          >
            Thú cưng
          </button>

          {/* Nhiệm vụ & Sự kiện */}
          <button
            type="button"
            onClick={(e) => {
              setActiveLivingTab('quests');
              setActiveModal('livingOffice');
              e.currentTarget.blur();
            }}
            data-testid="hud-open-living-btn"
            className={`relative flex min-h-[34px] items-center rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
              activeModal === 'livingOffice' ? theme.buttonActive : theme.buttonIdle
            }`}
          >
            <span>Nhiệm vụ &amp; Sự kiện</span>
            {totalLivingBadge > 0 && (
              <span
                aria-label={`${totalLivingBadge} phần thưởng sẵn sàng nhận`}
                className="ml-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white"
              >
                {totalLivingBadge}
              </span>
            )}
          </button>

          <div className={`h-4 w-px ${theme.dividerBar}`} aria-hidden="true" />

          {/* Compact Graphics Quality Selector */}
          <div
            role="group"
            aria-label="Chất lượng đồ họa 3D"
            className={`flex items-center gap-0.5 rounded-lg p-0.5 ${
              theme.isDark ? 'bg-slate-800' : 'bg-slate-200/80'
            }`}
            title="Chất lượng đồ họa"
            data-testid="graphics-quality-selector"
          >
            {GRAPHICS_QUALITY_ORDER.map((presetId) => {
              const active = graphicsQuality === presetId;
              const shortLabel: Record<GraphicsQuality, string> = {
                low: 'Thấp',
                medium: 'TB',
                high: 'Cao',
              };
              const fullLabel: Record<GraphicsQuality, string> = {
                low: 'Đồ họa Thấp (ưu tiên mượt)',
                medium: 'Đồ họa Trung bình (cân bằng)',
                high: 'Đồ họa Cao (chi tiết & đổ bóng)',
              };
              return (
                <button
                  key={presetId}
                  type="button"
                  aria-pressed={active}
                  title={fullLabel[presetId]}
                  onClick={(e) => {
                    setGraphicsQuality(presetId);
                    e.currentTarget.blur();
                  }}
                  data-testid={`graphics-preset-${presetId}`}
                  className={`min-h-[28px] rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
                    active
                      ? theme.isDark
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'bg-white text-slate-900 shadow-sm'
                      : theme.isDark
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  {shortLabel[presetId]}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Active Seasonal Event subtle ribbon */}
        {activeSeasonalEvent !== 'normal' && (
          <div
            className="pointer-events-auto flex items-center gap-2 rounded-lg border border-white/40 px-3 py-0.5 text-[11px] font-bold text-white shadow-sm whitespace-nowrap"
            style={{ backgroundColor: seasonalDef.accentColor }}
            data-testid="active-seasonal-banner"
          >
            <span>{seasonalDef.nameVi}</span>
            <span className="opacity-95">· {seasonalDef.bannerTextVi}</span>
          </div>
        )}

        {/* Non-blocking Gift Burst indicator */}
        {recentGiftBurst && (
          <div
            role="status"
            className="pointer-events-none rounded-xl border border-pink-300 bg-pink-50 px-4 py-1.5 text-xs font-bold text-pink-900 shadow-lg whitespace-nowrap"
            data-testid="gift-burst-banner"
          >
            ♥ Bạn vừa tặng {recentGiftBurst.itemNameVi} cho {recentGiftBurst.toPlayerName}!
          </div>
        )}
      </div>

      {/* Floating V2 Toast Notifications positioned cleanly above E-key hint */}
      {toasts.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed bottom-[76px] left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-1.5"
          data-testid="v2-toast-container"
        >
          {toasts.slice(-2).map((toast) => (
            <div
              key={toast.id}
              className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold shadow-md whitespace-nowrap ${
                toast.tone === 'success'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                  : toast.tone === 'warning'
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : theme.isDark
                      ? 'border-slate-600 bg-slate-900 text-slate-50'
                      : 'border-slate-300 bg-white text-slate-900'
              }`}
            >
              {toast.textVi}
            </div>
          ))}
        </div>
      )}
    </>
  );
};
