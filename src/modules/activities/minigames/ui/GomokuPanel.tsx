import { RotateCcw } from 'lucide-react';
import { checkGomokuWinner, createGomokuBoard, GOMOKU_SIZE, isGomokuDraw } from '../domain/gomoku';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { GameTableStatus, useGameTable, type CompleteGame } from './useGameTable';

const emptyBoard = createGomokuBoard();

export function GomokuPanel({ onComplete }: { onComplete: CompleteGame }) {
  const table = useGameTable('gomoku', onComplete);
  const { game, play } = table;
  const { board, lastMove, movesCount } = game?.state ?? { board: emptyBoard, lastMove: null, movesCount: 0 };
  const winResult = checkGomokuWinner(board);
  const isDraw = !winResult && isGomokuDraw(board);
  const isFinished = Boolean(game?.result);
  const winningSet = new Set(winResult?.line.map(([r, c]) => `${r}-${c}`));
  const statusText = winResult
    ? winResult.winner === 1
      ? 'Chúc mừng! Bạn đã thắng (5 quân liên tiếp)'
      : 'Đồng nghiệp AI đã thắng ván này!'
    : isDraw
      ? 'Hòa cờ! Bàn cờ đã kín chỗ.'
      : 'Lượt của bạn (X — Xanh dương)';

  return (
    <div className="flex flex-col items-center gap-2.5">
      <GameTableStatus {...table} />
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
                disabled={isFinished || !game || cell !== 0}
                onClick={() => play({ type: 'cell', row: r, col: c })}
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
          onClick={table.restart}
          className={`flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 ${FOCUS_RING}`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Ván mới
        </button>
      </div>
    </div>
  );
}
