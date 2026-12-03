import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  applyGomokuMove,
  checkGomokuWinner,
  createGomokuBoard,
  GOMOKU_SIZE,
  isGomokuDraw,
  selectBotGomokuMove,
  type GomokuBoard,
  type GomokuMove,
} from '../domain/gomoku';
import type { GameResultProof } from '../../../../kernel/types/activity';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';

export function GomokuPanel({
  onSubmitProof,
}: {
  onSubmitProof: (proof: GameResultProof) => Promise<void>;
}) {
  const [board, setBoard] = useState<GomokuBoard>(() => createGomokuBoard());
  const [turn, setTurn] = useState<1 | 2>(1);
  const [lastMove, setLastMove] = useState<GomokuMove | null>(null);
  const [movesCount, setMovesCount] = useState(0);
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);
  const botTimerRef = useRef<number | null>(null);

  const winResult = useMemo(() => checkGomokuWinner(board), [board]);
  const isDraw = useMemo(() => (winResult ? false : isGomokuDraw(board)), [board, winResult]);
  const isFinished = Boolean(winResult || isDraw);

  const winningSet = useMemo(() => {
    const set = new Set<string>();
    if (winResult) {
      for (const [r, c] of winResult.line) set.add(`${r}-${c}`);
    }
    return set;
  }, [winResult]);

  useEffect(() => {
    return () => {
      if (botTimerRef.current !== null) window.clearTimeout(botTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isFinished || submittedRef.current) return;
    submittedRef.current = true;
    const outcome = winResult?.winner === 1 ? 'win' : isDraw ? 'draw' : 'loss';
    const score =
      outcome === 'win'
        ? Math.max(120, 420 - movesCount * 8)
        : outcome === 'draw'
          ? 140
          : Math.min(90, movesCount * 10);
    void onSubmitProof({
      gameId: 'gomoku',
      score,
      durationMs: Math.max(1000, Date.now() - startedAtRef.current),
      movesCount,
      outcome,
      clientTimestamp: Date.now(),
    });
  }, [isFinished, winResult, isDraw, movesCount, onSubmitProof]);

  useEffect(() => {
    if (turn !== 2 || isFinished) return;
    botTimerRef.current = window.setTimeout(() => {
      const botMove = selectBotGomokuMove(board, 2);
      if (botMove) {
        const next = applyGomokuMove(board, botMove.row, botMove.col, 2);
        if (next) {
          setBoard(next);
          setLastMove(botMove);
        }
      }
      setTurn(1);
      botTimerRef.current = null;
    }, 220);

    return () => {
      if (botTimerRef.current !== null) {
        window.clearTimeout(botTimerRef.current);
        botTimerRef.current = null;
      }
    };
  }, [turn, board, isFinished]);

  const handleCellClick = (row: number, col: number) => {
    if (isFinished || turn !== 1) return;
    const next = applyGomokuMove(board, row, col, 1);
    if (!next) return;
    setBoard(next);
    setLastMove({ row, col });
    setMovesCount((m) => m + 1);
    if (!checkGomokuWinner(next) && !isGomokuDraw(next)) {
      setTurn(2);
    }
  };

  const handleRestart = () => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setBoard(createGomokuBoard());
    setTurn(1);
    setLastMove(null);
    setMovesCount(0);
    startedAtRef.current = Date.now();
    submittedRef.current = false;
  };

  const statusText = winResult
    ? winResult.winner === 1
      ? 'Chúc mừng! Bạn đã thắng (5 quân liên tiếp)'
      : 'Đồng nghiệp AI đã thắng ván này!'
    : isDraw
      ? 'Hòa cờ! Bàn cờ đã kín chỗ.'
      : turn === 1
        ? 'Lượt của bạn (X — Xanh dương)'
        : 'Đồng nghiệp AI đang tính nước (O)...';

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        data-testid="gomoku-status"
        className={`flex w-full max-w-[420px] items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold ${
          winResult?.winner === 1
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
            : winResult?.winner === 2
              ? 'border-rose-300 bg-rose-50 text-rose-900'
              : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <span>{statusText}</span>
        <span className="font-mono-num text-[11px] text-slate-600">Nước: {movesCount}</span>
      </div>

      <div
        data-testid="gomoku-board"
        className="grid gap-1 rounded-xl border-2 border-[#a87c4f] bg-[#d8b484] p-2 shadow-inner"
        style={{ gridTemplateColumns: `repeat(${GOMOKU_SIZE}, minmax(0, 1fr))` }}
      >
        {board.map((rowArr, r) =>
          rowArr.map((cell, c) => {
            const key = `${r}-${c}`;
            const isWinCell = winningSet.has(key);
            const isLast = lastMove?.row === r && lastMove?.col === c;
            return (
              <button
                key={key}
                type="button"
                data-testid={`gomoku-cell-${r}-${c}`}
                aria-label={`Ô hàng ${r + 1} cột ${c + 1}${cell === 1 ? ' đã đánh X' : cell === 2 ? ' đã đánh O' : ' trống'}`}
                disabled={isFinished || turn !== 1 || cell !== 0}
                onClick={() => handleCellClick(r, c)}
                className={`flex h-[30px] w-[30px] [@media(min-height:820px)]:h-9 [@media(min-height:820px)]:w-9 items-center justify-center rounded-md border text-sm font-extrabold transition-colors ${FOCUS_RING} ${
                  isWinCell
                    ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
                    : isLast
                      ? 'border-sky-500 bg-[#f6ecd9]'
                      : 'border-[#c29b6c] bg-[#f2e2c6] hover:bg-[#faf0de]'
                } disabled:cursor-default`}
              >
                {cell === 1 && <span className="text-[#1d4ed8]">X</span>}
                {cell === 2 && <span className="text-[#c2410c]">O</span>}
              </button>
            );
          }),
        )}
      </div>

      <div className="flex items-center gap-3">
        <span className="text-[11px] font-medium text-slate-600">
          Nhấn vào ô trống để xếp 5 quân X liên tiếp
        </span>
        <button
          type="button"
          data-testid="gomoku-restart"
          onClick={handleRestart}
          className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 ${FOCUS_RING}`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Ván mới
        </button>
      </div>
    </div>
  );
}
