import React from 'react';
import { GRAPHICS_QUALITY_ORDER } from '../engine/graphicsSettings';
import { DAILY_QUEST_DEFINITIONS, getSeasonalEventDefinition } from '../engine/livingOfficeEngine';
import { useEconomyStore } from '../store/useEconomyStore';
import { useGameStore } from '../store/useGameStore';
import type { GraphicsQuality } from '../types/v2';

/**
 * Compact, uncluttered V2 HUD toolbar anchored cleanly at top-center
 * (strictly between top-left Zone Nav and top-right Profile/Audio/Lighting controls)
 * plus non-blocking floating toast notices and seasonal banner pill.
 */
export const V2HudToolbar: React.FC = () => {
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const activeModal = useGameStore((s) => s.activeModal);

  const profile = useEconomyStore((s) => s.profile);
  const world = useEconomyStore((s) => s.world);
  const graphicsQuality = useEconomyStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useEconomyStore((s) => s.setGraphicsQuality);
  const setActiveShopTab = useEconomyStore((s) => s.setActiveShopTab);
  const setActiveGameTab = useEconomyStore((s) => s.setActiveGameTab);
  const setActiveLivingTab = useEconomyStore((s) => s.setActiveLivingTab);
  const toasts = useEconomyStore((s) => s.toasts);
  const recentGiftBurst = useEconomyStore((s) => s.recentGiftBurst);

  const claimableQuestCount = DAILY_QUEST_DEFINITIONS.filter((q) => {
    const p = profile.quests[q.id];
    return p && !p.claimed && p.progress >= q.target;
  }).length;

  const claimableAchCount = profile.unlockedAchievements.filter(
    (id) => !profile.claimedAchievements.includes(id),
  ).length;
  const totalLivingBadge = claimableQuestCount + claimableAchCount;

  const seasonalDef = getSeasonalEventDefinition(world.activeSeasonalEvent);
  const showGiftBurst = recentGiftBurst && Date.now() < recentGiftBurst.expiresAt;

  return (
    <>
      {/* Sub-header Compact V2 Bar positioned cleanly below top row so zero elements overlap at 1440x900 */}
      <div className="pointer-events-none fixed left-1/2 top-[64px] z-[15] flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div
          className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-300/90 bg-[#fbfaf7]/95 px-2 py-1 shadow-sm"
          data-testid="v2-hud-toolbar"
        >
          {/* Office Coins Pill */}
          <button
            type="button"
            onClick={(e) => {
              setActiveShopTab('history');
              setActiveModal('shop');
              e.currentTarget.blur();
            }}
            data-testid="hud-coin-pill"
            title="Ví Office Coins (OC)"
            className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-extrabold text-amber-800 transition-colors hover:bg-amber-100 whitespace-nowrap"
          >
            <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
            <span>{profile.walletBalance.toLocaleString('vi-VN')} OC</span>
          </button>

          <div className="h-4 w-px bg-slate-200" />

          {/* Cửa hàng / Kho đồ */}
          <button
            type="button"
            onClick={(e) => {
              setActiveShopTab('shop');
              setActiveModal('shop');
              e.currentTarget.blur();
            }}
            data-testid="hud-open-shop-btn"
            className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeModal === 'shop'
                ? 'bg-[#223042] text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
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
            className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeModal === 'gameCenter'
                ? 'bg-[#223042] text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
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
            className={`rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeModal === 'deskEditor'
                ? 'bg-[#223042] text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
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
            className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200/70 whitespace-nowrap"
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
            className={`relative rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeModal === 'livingOffice'
                ? 'bg-[#223042] text-white'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            Nhiệm vụ &amp; Sự kiện
            {totalLivingBadge > 0 && (
              <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                {totalLivingBadge}
              </span>
            )}
          </button>

          <div className="h-4 w-px bg-slate-200" />

          {/* Compact Graphics Quality Selector */}
          <div
            className="flex items-center gap-0.5 rounded-lg bg-slate-200/70 p-0.5"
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
              return (
                <button
                  key={presetId}
                  type="button"
                  onClick={(e) => {
                    setGraphicsQuality(presetId);
                    e.currentTarget.blur();
                  }}
                  data-testid={`graphics-preset-${presetId}`}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {shortLabel[presetId]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Seasonal Event subtle ribbon */}
        {world.activeSeasonalEvent !== 'normal' && (
          <div
            className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/60 px-3 py-0.5 text-[11px] font-bold text-white shadow-sm whitespace-nowrap"
            style={{ backgroundColor: seasonalDef.accentColor }}
            data-testid="active-seasonal-banner"
          >
            <span>{seasonalDef.nameVi}</span>
            <span className="opacity-90">· {seasonalDef.bannerTextVi}</span>
          </div>
        )}

        {/* Non-blocking Gift Burst indicator stacked cleanly below seasonal ribbon */}
        {showGiftBurst && recentGiftBurst && (
          <div
            className="pointer-events-none rounded-xl border border-pink-200 bg-pink-50 px-4 py-1.5 text-xs font-bold text-pink-800 shadow-lg whitespace-nowrap"
            data-testid="gift-burst-banner"
          >
            ♥ Bạn vừa tặng {recentGiftBurst.itemNameVi} cho {recentGiftBurst.toPlayerName}!
          </div>
        )}
      </div>

      {/* Floating V2 Toast Notifications positioned bottom-center above E-key hint (zero overlap with corner panels) */}
      {toasts.length > 0 && (
        <div
          className="pointer-events-none fixed bottom-[76px] left-1/2 z-40 flex -translate-x-1/2 flex-col items-center gap-1.5"
          data-testid="v2-toast-container"
        >
          {toasts.slice(-2).map((toast) => (
            <div
              key={toast.id}
              className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold shadow-md whitespace-nowrap ${
                toast.tone === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : toast.tone === 'warning'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-800'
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
