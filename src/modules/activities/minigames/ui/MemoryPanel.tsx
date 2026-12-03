import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  createInitialMemoryState,
  flipMemoryCard,
  resolveMemoryMismatch,
  type MemoryGameState,
} from '../domain/memoryEngine';
import type { GameResultProof } from '../../../../kernel/types/activity';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';

export function MemoryPanel({
  onSubmitProof,
}: {
  onSubmitProof: (proof: GameResultProof) => Promise<void>;
}) {
  const [state, setState] = useState<MemoryGameState>(() => createInitialMemoryState());
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);
  const mismatchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (mismatchTimerRef.current !== null) window.clearTimeout(mismatchTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!state.locked) return;
    mismatchTimerRef.current = window.setTimeout(() => {
      setState((prev) => resolveMemoryMismatch(prev));
      mismatchTimerRef.current = null;
    }, 620);
    return () => {
      if (mismatchTimerRef.current !== null) {
        window.clearTimeout(mismatchTimerRef.current);
        mismatchTimerRef.current = null;
      }
    };
  }, [state.locked]);

  useEffect(() => {
    if (!state.completed || submittedRef.current) return;
    submittedRef.current = true;
    void onSubmitProof({
      gameId: 'memory',
      score: state.score,
      durationMs: Math.max(1000, Date.now() - startedAtRef.current),
      movesCount: state.movesCount,
      outcome: 'win',
      clientTimestamp: Date.now(),
    });
  }, [state.completed, state.score, state.movesCount, onSubmitProof]);

  const handleRestart = () => {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    setState(createInitialMemoryState());
    startedAtRef.current = Date.now();
    submittedRef.current = false;
  };

  return (
    <div className="flex flex-col items-center gap-3" data-testid="memory-game-panel">
      <div className="flex w-full max-w-[380px] items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800">
        <span>
          Đã ghép:{' '}
          <strong className="font-mono-num text-emerald-700">
            {state.matchesFound}/{state.totalPairs}
          </strong>
        </span>
        <span className="font-mono-num">Lượt lật: {state.movesCount}</span>
        <span className="font-mono-num">Điểm: {state.score}</span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {state.cards.map((card, idx) => {
          const revealed = card.flipped || card.matched;
          return (
            <button
              key={card.id}
              type="button"
              data-testid={`memory-card-${idx}`}
              aria-label={
                revealed ? `Thẻ ${card.labelVi}${card.matched ? ' (đã ghép)' : ''}` : `Úp thẻ số ${idx + 1}`
              }
              disabled={revealed || state.locked}
              onClick={() => setState((prev) => flipMemoryCard(prev, idx))}
              className={`flex h-20 w-20 flex-col items-center justify-center rounded-xl border-2 text-xs font-bold transition-all ${FOCUS_RING} ${
                card.matched
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                  : revealed
                    ? 'border-slate-300 bg-white text-slate-900'
                    : 'border-slate-700 bg-[#223042] text-amber-200 hover:bg-[#2c3e55]'
              }`}
            >
              {revealed ? (
                <>
                  <span
                    className="mb-1 flex h-8 w-8 items-center justify-center rounded-lg text-xs font-extrabold text-white"
                    style={{ backgroundColor: card.accentColor }}
                  >
                    {card.symbol}
                  </span>
                  <span className="text-[10px] leading-tight">{card.labelVi}</span>
                </>
              ) : (
                <span className="text-base">?</span>
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={handleRestart}
        className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 ${FOCUS_RING}`}
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Xáo bài chơi lại
      </button>
    </div>
  );
}
