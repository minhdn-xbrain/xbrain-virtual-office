import { officeBusinessTime } from '../../../../app/officeBusinessClock';
import { useOfficeOverlayStore } from '../../../../ui/overlay/useOfficeOverlayStore';
import { overlayManager } from '../../../../ui/overlay/OverlayManager';
import { useMinigamesStore } from '../store/useMinigamesStore';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Grid3X3, Trophy, X } from 'lucide-react';
import { getMiniGameLabelVi } from '../domain/leaderboard';
import type { DailyCapsState } from '../../../../kernel/types/economy';
import type { MiniGameId } from '../../../../kernel/types/activity';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { GomokuPanel } from './GomokuPanel';
import { MemoryPanel } from './MemoryPanel';
import { SnakePanel } from './SnakePanel';
import { TetrisPanel } from './TetrisPanel';

interface RewardBannerState {
  grantedOc: number;
  messageVi: string;
}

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
  canEarnOc: boolean;
  walletBalance: number;
  dailyCaps: DailyCapsState;
  dailyGameCoinCap: number;
  normalizeDailyCaps: (caps: DailyCapsState, at: number, timeZone: string) => DailyCapsState;
  remainingCooldown: (caps: DailyCapsState, gameId: MiniGameId, at: number) => number;
}

export const GameCenterModal: React.FC<GameCenterProps> = ({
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
  const activeGameTab = useMinigamesStore((s) => s.activeGameTab);
  const setActiveGameTab = useMinigamesStore((s) => s.setActiveGameTab);
  const submitGameResult = useMinigamesStore((s) => s.submitGameResult);

  const [rewardBanner, setRewardBanner] = useState<RewardBannerState | null>(null);
  const [boardFilter, setBoardFilter] = useState<MiniGameId>('gomoku');

  const normalizedCaps = useMemo(() => {
    const { now, timeZone } = officeBusinessTime();
    return normalizeDailyCaps(dailyCaps, now, timeZone);
  }, [dailyCaps, normalizeDailyCaps]);

  const completeGame = useCallback(
    async (sessionId: string) => {
      const res = await submitGameResult(sessionId);
      const evalMeta = res.meta?.rewardEvaluation as { grantedOc: number; reasonVi: string } | undefined;
      if (evalMeta && !res.deduplicated) {
        setRewardBanner({
          grantedOc: evalMeta.grantedOc,
          messageVi: evalMeta.reasonVi,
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
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2"
        >
          {(
            [
              { id: 'gomoku', label: 'Cờ Caro 9×9' },
              { id: 'snake', label: 'Snake' },
              { id: 'tetris', label: 'Tetris' },
              { id: 'memory', label: 'Lật Thẻ' },
              { id: 'leaderboard', label: 'Bảng xếp hạng' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeGameTab === tab.id}
              data-testid={`gamecenter-tab-${tab.id}`}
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

        {/* Active Game or Leaderboard */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          {activeGameTab === 'gomoku' && <GomokuPanel onComplete={completeGame} />}
          {activeGameTab === 'snake' && <SnakePanel onComplete={completeGame} />}
          {activeGameTab === 'tetris' && <TetrisPanel onComplete={completeGame} />}
          {activeGameTab === 'memory' && <MemoryPanel onComplete={completeGame} />}

          {activeGameTab === 'leaderboard' && (
            <div className="space-y-3" data-testid="gamecenter-leaderboard">
              <div className="flex flex-wrap gap-1.5">
                {(['gomoku', 'snake', 'tetris', 'memory'] as const).map((gid) => (
                  <button
                    key={gid}
                    type="button"
                    onClick={() => setBoardFilter(gid)}
                    className={`min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
                      boardFilter === gid
                        ? 'border-teal-700 bg-teal-700 text-white'
                        : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {getMiniGameLabelVi(gid)}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {(leaderboards[boardFilter] ?? []).map((entry, index) => (
                  <div key={entry.playerId} className="flex items-center justify-between px-4 py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                          index === 0
                            ? 'bg-amber-100 text-amber-900'
                            : index === 1
                              ? 'bg-slate-200 text-slate-800'
                              : index === 2
                                ? 'bg-orange-100 text-orange-900'
                                : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span className="font-bold text-slate-900">{entry.playerName}</span>
                      {entry.isNpc && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          Đồng nghiệp
                        </span>
                      )}
                    </div>
                    <div className="font-mono-num flex items-center gap-1 font-bold text-slate-900">
                      {index === 0 && <Trophy className="h-3.5 w-3.5 text-amber-500" />}
                      <span>{entry.score.toLocaleString('vi-VN')} điểm</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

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
