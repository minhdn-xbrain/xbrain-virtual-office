import { useEffect, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';
import { officeBusinessTime } from '../../../../app/officeBusinessClock';
import type {
  GameLeaderboards,
  LeaderboardEntry,
  LeaderboardPeriod,
  LeaderboardPeriods,
  MiniGameId,
} from '../../../../kernel/types/activity';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { getMiniGameLabelVi, isLeaderboardWindowObserved, readLeaderboardPeriod } from '../domain/leaderboard';

const games = ['gomoku', 'snake', 'tetris', 'memory'] as const;
const periods = [
  ['lifetime', 'Tất cả thời gian'],
  ['today', 'Hôm nay'],
  ['week', 'Tuần này'],
] as const;
const filterClass = (active: boolean) =>
  `min-h-[34px] rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${FOCUS_RING} ${
    active ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
  }`;

export function LeaderboardPanel({
  leaderboards,
  leaderboardPeriods,
  observation,
  game,
  period,
  setGame,
  setPeriod,
  refresh,
}: {
  leaderboards: GameLeaderboards;
  leaderboardPeriods?: LeaderboardPeriods;
  observation?: { at: number; timeZone: string };
  game: MiniGameId;
  period: LeaderboardPeriod;
  setGame: (game: MiniGameId) => void;
  setPeriod: (period: LeaderboardPeriod) => void;
  refresh?: () => Promise<void>;
}) {
  const [loadState, setLoadState] = useState<'ready' | 'loading' | 'error'>('ready');
  const operation = useRef<object | undefined>(undefined);
  const [, tick] = useState(0);
  useEffect(() => {
    // Expire old period keys even if no one submits a new score after midnight.
    const timer = window.setInterval(() => tick((value) => value + 1), 1000);
    return () => {
      window.clearInterval(timer);
      operation.current = undefined;
    };
  }, []);

  const { now, timeZone } = officeBusinessTime();
  let currentWindowObserved = period === 'lifetime';
  let entries: readonly LeaderboardEntry[] = period === 'lifetime' ? leaderboards[game] : [];
  let trackingDate: string | undefined;
  if (period !== 'lifetime') {
    try {
      if (leaderboardPeriods) {
        const { trackedFrom } = leaderboardPeriods;
        if (!Number.isSafeInteger(trackedFrom) || trackedFrom < 0 || !Number.isFinite(new Date(trackedFrom).getTime()))
          throw new RangeError('Invalid leaderboard tracking date.');
        const date = new Intl.DateTimeFormat('vi-VN', {
          timeZone: leaderboardPeriods.timeZone,
          dateStyle: 'short',
        }).format(trackedFrom);
        if (leaderboardPeriods.timeZone === timeZone) trackingDate = date;
      }
      currentWindowObserved = isLeaderboardWindowObserved(period, observation, now, timeZone);
      entries = readLeaderboardPeriod(leaderboards, leaderboardPeriods, period, game, now, timeZone);
    } catch {
      // A malformed date/clock is not evidence that this period has no results.
      currentWindowObserved = false;
    }
  }

  async function load() {
    if (!refresh || operation.current) return;
    const request = {};
    operation.current = request;
    try {
      const pending = refresh();
      setLoadState('loading');
      await pending;
      if (operation.current === request) setLoadState('ready');
    } catch {
      if (operation.current === request) setLoadState('error');
    } finally {
      if (operation.current === request) operation.current = undefined;
    }
  }

  return (
    <div className="space-y-3" data-testid="gamecenter-leaderboard">
      <div role="group" aria-label="Trò chơi xếp hạng" className="flex flex-wrap gap-1.5">
        {games.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={game === id}
            onClick={() => setGame(id)}
            className={filterClass(game === id)}
          >
            {getMiniGameLabelVi(id)}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Kỳ xếp hạng" className="flex flex-wrap gap-1.5">
        {periods.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={period === id}
            onClick={() => setPeriod(id)}
            className={filterClass(period === id)}
          >
            {label}
          </button>
        ))}
      </div>
      {period !== 'lifetime' && (
        <p className="text-xs text-slate-600">
          Tính theo giờ văn phòng ({timeZone}). Chỉ gồm điểm ghi nhận từ khi bật xếp hạng theo kỳ; điểm cũ vẫn ở mục Tất
          cả thời gian.
          {trackingDate && ` Điểm đầu tiên được ghi nhận ngày ${trackingDate}.`}
        </p>
      )}
      {refresh ? (
        <button
          type="button"
          className={`${filterClass(false)} aria-disabled:opacity-50`}
          aria-disabled={loadState === 'loading'}
          onClick={load}
        >
          {loadState === 'error' ? 'Thử tải lại bảng xếp hạng' : 'Tải lại bảng xếp hạng'}
        </button>
      ) : (
        <p className="text-xs text-slate-600">
          Đang hiển thị dữ liệu xếp hạng hiện có. Không thể tải lại thủ công trong phiên này.
        </p>
      )}
      {refresh && loadState === 'loading' && <p role="status">Đang tải lại bảng xếp hạng…</p>}
      {refresh && loadState === 'error' && (
        <p role="alert">Không thể tải lại bảng xếp hạng. Đang dùng dữ liệu tải thành công gần nhất.</p>
      )}
      <div
        className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white"
        role="region"
        aria-busy={Boolean(refresh) && loadState === 'loading'}
        aria-label="Kết quả xếp hạng"
      >
        {entries.map((entry, index) => (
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
        {!entries.length && (!refresh || loadState === 'ready') && (
          <p className="px-4 py-3 text-xs text-slate-600">
            {currentWindowObserved
              ? 'Không có điểm xếp hạng trong phạm vi này.'
              : refresh
                ? 'Chưa cập nhật dữ liệu kỳ này. Hãy tải lại bảng xếp hạng.'
                : 'Chưa cập nhật dữ liệu kỳ này.'}
          </p>
        )}
      </div>
    </div>
  );
}
