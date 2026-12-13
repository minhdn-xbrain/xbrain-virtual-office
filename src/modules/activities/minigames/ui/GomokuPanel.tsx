import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { checkGomokuWinner, createGomokuBoard, GOMOKU_SIZE, isGomokuDraw } from '../domain/gomoku';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { GameTableStatus, useGameTable, type CompleteGame } from './useGameTable';

const emptyBoard = createGomokuBoard();

export function GomokuPanel({ onComplete }: { onComplete: CompleteGame }) {
  const table = useGameTable('gomoku', onComplete);
  const [focusedCell, setFocusedCell] = useState('0-0');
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
        role="status"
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
        role="grid"
        aria-label="Bàn cờ Caro"
        aria-describedby="gomoku-controls"
        data-testid="gomoku-board"
        className="grid w-full max-w-[24rem] gap-1 rounded-xl border-2 border-[#a87c4f] bg-[#d8b484] p-2 shadow-inner"
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
          if (!(event.target instanceof HTMLButtonElement)) return;
          const row = Number(event.target.dataset.row);
          const col = Number(event.target.dataset.col);
          if (!Number.isInteger(row) || !Number.isInteger(col)) return;
          const offset = {
            ArrowLeft: [0, -1],
            ArrowRight: [0, 1],
            ArrowUp: [-1, 0],
            ArrowDown: [1, 0],
          }[event.key];
          if (!offset) return;
          event.preventDefault();
          event.stopPropagation();
          const nextRow = Math.max(0, Math.min(GOMOKU_SIZE - 1, row + offset[0]));
          const nextCol = Math.max(0, Math.min(GOMOKU_SIZE - 1, col + offset[1]));
          event.currentTarget
            .querySelector<HTMLButtonElement>(`[data-row="${nextRow}"][data-col="${nextCol}"]`)
            ?.focus();
        }}
      >
        {board.map((rowArr, r) => (
          <div
            key={r}
            role="row"
            className="grid gap-1"
            style={{ gridTemplateColumns: `repeat(${GOMOKU_SIZE}, minmax(0, 1fr))` }}
          >
            {rowArr.map((cell, c) => {
              const key = `${r}-${c}`;
              const isWinCell = winningSet.has(key);
              const isLast = lastMove?.row === r && lastMove?.col === c;
              const unavailable = isFinished || !game || cell !== 0;
              return (
                <div key={key} role="gridcell" className="min-w-0">
                  <button
                    type="button"
                    tabIndex={focusedCell === key ? 0 : -1}
                    data-row={r}
                    data-col={c}
                    data-testid={`gomoku-cell-${r}-${c}`}
                    aria-label={`Ô hàng ${r + 1} cột ${c + 1}${cell === 1 ? ' đã đánh X' : cell === 2 ? ' đã đánh O' : ' trống'}`}
                    aria-disabled={unavailable}
                    onFocus={() => setFocusedCell(key)}
                    onClick={() => {
                      if (!unavailable) play({ type: 'cell', row: r, col: c });
                    }}
                    className={`grid aspect-square w-full place-items-center rounded-md border text-sm font-extrabold transition-colors ${FOCUS_RING} ${
                      isWinCell
                        ? 'border-amber-500 bg-amber-100 ring-2 ring-amber-400'
                        : isLast
                          ? 'border-sky-500 bg-[#f6ecd9]'
                          : 'border-[#c29b6c] bg-[#f2e2c6] hover:bg-[#faf0de]'
                    } aria-disabled:cursor-default`}
                  >
                    {cell === 1 && <span className="text-[#1d4ed8]">X</span>}
                    {cell === 2 && <span className="text-[#c2410c]">O</span>}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <span id="gomoku-controls" className="text-xs font-medium text-slate-600">
          Chọn ô trống để xếp 5 quân X. Dùng phím mũi tên để di chuyển và Enter để đánh.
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
