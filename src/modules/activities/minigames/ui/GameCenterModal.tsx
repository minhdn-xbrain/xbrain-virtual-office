import { officeBusinessTime } from '../../../../app/officeBusinessClock';
import { useOfficeOverlayStore } from '../../../../ui/overlay/useOfficeOverlayStore';
import { overlayManager } from '../../../../ui/overlay/OverlayManager';
import { useMinigamesStore } from '../store/useMinigamesStore';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Grid3X3, X } from 'lucide-react';
import { LeaderboardPanel } from './LeaderboardPanel';
import type { DailyCapsState } from '../../../../kernel/types/economy';
import type { LeaderboardPeriod, MiniGameId } from '../../../../kernel/types/activity';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { GomokuPanel } from './GomokuPanel';
import { MemoryPanel } from './MemoryPanel';
import { SnakePanel } from './SnakePanel';
import { TetrisPanel } from './TetrisPanel';

interface RewardBannerState {
  grantedOc: number;
  messageVi: string;
}

const gameTabs = [
  { id: 'gomoku', label: 'Cờ Caro 9×9' },
  { id: 'snake', label: 'Snake' },
  { id: 'tetris', label: 'Tetris' },
  { id: 'memory', label: 'Lật Thẻ' },
  { id: 'leaderboard', label: 'Bảng xếp hạng' },
] as const;

/**
 * Isolated cooldown timer badge so ticking every second NEVER re-renders active mini-game grids.
 */
function GameCooldownBadge({
  dailyCaps,
  activeGameTab,
  remainingCooldown,
}: {
  dailyCaps: DailyCapsState;
  activeGameTab: MiniGameId | 'leaderboard';
  remainingCooldown: (caps: DailyCapsState, gameId: MiniGameId, at: number) => number;
}) {
  const [nowTick, setNowTick] = useState(() => officeBusinessTime().now);

  const initialRemainingMs = activeGameTab === 'leaderboard' ? 0 : remainingCooldown(dailyCaps, activeGameTab, nowTick);

  useEffect(() => {
    if (initialRemainingMs <= 0) return;
    const id = window.setInterval(() => setNowTick(officeBusinessTime().now), 1000);
    return () => window.clearInterval(id);
  }, [initialRemainingMs > 0, activeGameTab, dailyCaps]);

  if (activeGameTab === 'leaderboard') return null;
  const remainingSec = Math.ceil(initialRemainingMs / 1000);
  if (remainingSec <= 0) return null;

  return (
    <span className="rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
      Hồi thưởng sau {remainingSec}s
    </span>
  );
}

interface GameCenterProps {
  refreshLeaderboard?: () => Promise<void>;
  canEarnOc: boolean;
  walletBalance: number;
  dailyCaps: DailyCapsState;
  dailyGameCoinCap: number;
  normalizeDailyCaps: (caps: DailyCapsState, at: number, timeZone: string) => DailyCapsState;
  remainingCooldown: (caps: DailyCapsState, gameId: MiniGameId, at: number) => number;
}

export const GameCenterModal: React.FC<GameCenterProps> = ({
  refreshLeaderboard,
  canEarnOc,
  walletBalance,
  dailyCaps,
  dailyGameCoinCap,
  normalizeDailyCaps,
  remainingCooldown,
}) => {
  const closeActiveModal = useOfficeOverlayStore((s) => s.closeActiveModal);
  const isGomokuModal = useOfficeOverlayStore((s) => s.activeModal === 'gomoku');
  const overlayId = isGomokuModal ? 'modal:gomoku' : 'modal:gameCenter';
  const dialogRef = useRef<HTMLDivElement>(null);
  const headerCloseRef = useRef<HTMLButtonElement>(null);
  const footerCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const containTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const dialog = dialogRef.current;
      const topmost = overlayManager.getTopmostOverlay();
      if (!dialog || (topmost && topmost.id !== overlayId)) return;

      const active = document.activeElement;
      const activeDialog = active?.closest('dialog, [role="dialog"], [role="alertdialog"]');
      if (activeDialog && activeDialog !== dialog && dialog.contains(activeDialog)) return;

      // The Close buttons bracket every game/tab; allow native order inside those stable endpoints.
      const fromEdge = event.shiftKey ? active === headerCloseRef.current : active === footerCloseRef.current;
      if (!dialog.contains(active) || fromEdge) {
        event.preventDefault();
        (event.shiftKey ? footerCloseRef : headerCloseRef).current?.focus();
      }
    };
    // A game control can become disabled or unmount and leave focus on body.
    document.addEventListener('keydown', containTab);
    return () => document.removeEventListener('keydown', containTab);
  }, [overlayId]);

  const closeFromControl = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail !== 0 || !overlayManager.close(overlayId)) closeActiveModal();
  };

  const leaderboards = useMinigamesStore((s) => s.leaderboards);
  const leaderboardPeriods = useMinigamesStore((s) => s.leaderboardPeriods);
  const observation = useMinigamesStore((s) => s.leaderboardObservation);
  const activeGameTab = useMinigamesStore((s) => s.activeGameTab);
  const setActiveGameTab = useMinigamesStore((s) => s.setActiveGameTab);
  const submitGameResult = useMinigamesStore((s) => s.submitGameResult);

  const [rewardBanner, setRewardBanner] = useState<RewardBannerState | null>(null);
  const tabsId = useId();
  const [focusedTab, setFocusedTab] = useState<MiniGameId | 'leaderboard' | null>(null);
  const [boardFilter, setBoardFilter] = useState<MiniGameId>('gomoku');
  const [boardPeriod, setBoardPeriod] = useState<LeaderboardPeriod>('lifetime');

  const normalizedCaps = useMemo(() => {
    const { now, timeZone } = officeBusinessTime();
    return normalizeDailyCaps(dailyCaps, now, timeZone);
  }, [dailyCaps, normalizeDailyCaps]);

  const completeGame = useCallback(
    async (sessionId: string) => {
      const res = await submitGameResult(sessionId);
      const evalMeta = res.meta?.rewardEvaluation as { grantedOc: number; reasonVi: string } | undefined;
      if (res.ok && evalMeta) {
        setRewardBanner({
          grantedOc: evalMeta.grantedOc,
          messageVi: res.deduplicated
            ? evalMeta.grantedOc > 0
              ? `Đã lưu kết quả và cộng ${evalMeta.grantedOc} OC.`
              : 'Đã lưu kết quả. Ván này không có thưởng OC.'
            : evalMeta.reasonVi,
        });
      }
      return res;
    },
    [submitGameResult],
  );

  const capPct = Math.min(100, Math.round((normalizedCaps.gameCoinsEarned / dailyGameCoinCap) * 100));
  const capReached = normalizedCaps.gameCoinsEarned >= dailyGameCoinCap;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gamecenter-modal-title"
      data-testid="game-center-modal"
      data-overlay-id={overlayId}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeActiveModal();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <Grid3X3 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="gamecenter-modal-title" className="text-base font-bold text-slate-900">
                Trung tâm Game A06 Arcade
              </h2>
              <p className="text-xs text-slate-600">
                {canEarnOc
                  ? 'Giải trí giờ nghỉ & nhận thưởng Office Coins (OC) mỗi ngày'
                  : 'Chế độ Khách: chơi thử không lưu điểm OC'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {canEarnOc && (
              <div className="font-mono-num rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
                {walletBalance.toLocaleString('vi-VN')} OC
              </div>
            )}
            <button
              ref={headerCloseRef}
              type="button"
              autoFocus
              data-testid="close-gamecenter-btn"
              aria-label="Đóng Trung tâm Game"
              title="Đóng (Esc)"
              onClick={closeFromControl}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Daily Cap Bar & Isolated Cooldown Badge */}
        {canEarnOc ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-2 text-xs">
            <div className="flex flex-1 items-center gap-2.5">
              <span className="font-semibold text-slate-800 whitespace-nowrap" data-testid="daily-cap-label">
                Đã nhận {normalizedCaps.gameCoinsEarned} / {dailyGameCoinCap} OC hôm nay
              </span>
              <div className="h-2 w-36 overflow-hidden rounded-full bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all ${capReached ? 'bg-emerald-600' : 'bg-amber-500'}`}
                  style={{ width: `${capPct}%` }}
                />
              </div>
              {capReached && (
                <span
                  title="Hết hạn mức OC hôm nay"
                  className="rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                >
                  Hết hạn mức OC hôm nay
                </span>
              )}
            </div>
            <GameCooldownBadge
              dailyCaps={dailyCaps}
              activeGameTab={activeGameTab}
              remainingCooldown={remainingCooldown}
            />
          </div>
        ) : (
          <div className="border-b border-slate-200 bg-[#fff8ee] px-5 py-2 text-xs text-[#8a482a]">
            Bạn có thể chơi toàn bộ mini-game ở chế độ luyện tập; kết quả và OC không được lưu vào tài khoản.
          </div>
        )}

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Danh sách trò chơi"
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocusedTab(null);
          }}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
            const from = tabs.indexOf(event.target as HTMLButtonElement);
            if (from < 0) return;
            // Leave native activation in charge of Enter and Space, even while a game is open.
            if (event.key === 'Enter' || event.key === ' ') {
              event.stopPropagation();
              return;
            }
            let next: number;
            switch (event.key) {
              case 'ArrowLeft':
                next = (from + tabs.length - 1) % tabs.length;
                break;
              case 'ArrowRight':
                next = (from + 1) % tabs.length;
                break;
              case 'Home':
                next = 0;
                break;
              case 'End':
                next = tabs.length - 1;
                break;
              default:
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            tabs[next].focus();
          }}
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2"
        >
          {gameTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${tabsId}-tab-${tab.id}`}
              aria-selected={activeGameTab === tab.id}
              aria-controls={`${tabsId}-panel-${tab.id}`}
              tabIndex={(focusedTab ?? activeGameTab) === tab.id ? 0 : -1}
              data-testid={`gamecenter-tab-${tab.id}`}
              onFocus={() => setFocusedTab(tab.id)}
              onClick={() => {
                setRewardBanner(null);
                setActiveGameTab(tab.id);
              }}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                activeGameTab === tab.id ? 'bg-[#223042] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Reward Feedback Banner */}
        {rewardBanner && (
          <div
            role="status"
            data-testid="game-reward-banner"
            className={`mx-5 mt-3 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              rewardBanner.grantedOc > 0
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            {rewardBanner.messageVi}
          </div>
        )}

        {gameTabs.map(({ id }) => {
          const active = id === activeGameTab;
          return (
            <div
              key={id}
              id={`${tabsId}-panel-${id}`}
              role="tabpanel"
              aria-labelledby={`${tabsId}-tab-${id}`}
              hidden={!active}
              tabIndex={active ? 0 : -1}
              className={`flex-1 overflow-y-auto px-5 py-3 ${FOCUS_RING}`}
            >
              {active && id === 'gomoku' && <GomokuPanel onComplete={completeGame} />}
              {active && id === 'snake' && <SnakePanel onComplete={completeGame} />}
              {active && id === 'tetris' && <TetrisPanel onComplete={completeGame} />}
              {active && id === 'memory' && <MemoryPanel onComplete={completeGame} />}
              {active && id === 'leaderboard' && (
                <LeaderboardPanel
                  leaderboards={leaderboards}
                  leaderboardPeriods={leaderboardPeriods}
                  observation={observation}
                  game={boardFilter}
                  period={boardPeriod}
                  setGame={setBoardFilter}
                  setPeriod={setBoardPeriod}
                  refresh={refreshLeaderboard}
                />
              )}
            </div>
          );
        })}

        {/* Consistent Modal Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-white px-5 py-2.5 text-xs text-slate-600">
          <span>Nhấn Esc để đóng Trung tâm Game và quay lại văn phòng</span>
          <button
            ref={footerCloseRef}
            type="button"
            onClick={closeFromControl}
            className={`min-h-[34px] rounded-lg bg-[#223042] px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#192433] ${FOCUS_RING}`}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};

export default GameCenterModal;
