import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, RotateCw } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { inputManager } from '../../../../world/engine/input/InputManager';
import { createInitialTetrisState, TETRIS_HEIGHT, TETRIS_WIDTH, TETROMINO_COLORS } from '../domain/tetrisEngine';
import type { GameInput } from '../../../../kernel/types/gameSession';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { GameTableStatus, useGameTable, type CompleteGame } from './useGameTable';

const initial = createInitialTetrisState();
const pieceControls = [
  { type: 'left', label: 'Sang trái', icon: ArrowLeft },
  { type: 'right', label: 'Sang phải', icon: ArrowRight },
  { type: 'up', label: 'Xoay khối', icon: RotateCw },
  { type: 'down', label: 'Hạ xuống', icon: ArrowDown },
  { type: 'drop', label: 'Thả nhanh', icon: ArrowDownToLine },
] as const;

export function TetrisPanel({ onComplete }: { onComplete: CompleteGame }) {
  const table = useGameTable('tetris', onComplete);
  const { game, play } = table;
  const state = game?.state ?? initial;
  const running = game?.running;
  const latest = useRef(play);
  latest.current = play;
  useEffect(
    () =>
      inputManager.registerScope(
        'minigame-tetris',
        'minigame',
        (event, key, type) => {
          if (type !== 'keydown') return false;
          let action: GameInput | undefined;
          if (key === 'arrowleft' || key === 'a') action = { type: 'left' };
          else if (key === 'arrowright' || key === 'd') action = { type: 'right' };
          else if (key === 'arrowdown' || key === 's') action = { type: 'down' };
          else if (key === 'arrowup' || key === 'w') action = { type: 'up' };
          else if (key === ' ') action = { type: 'drop' };
          if (!action) return false;
          event.preventDefault?.();
          latest.current(action);
          return true;
        },
        10,
      ),
    [],
  );

  const displayBoard = useMemo(() => {
    const grid = state.board.map((row) => [...row]);
    for (let r = 0; r < state.current.matrix.length; r += 1) {
      for (let c = 0; c < state.current.matrix[r].length; c += 1) {
        if (!state.current.matrix[r][c]) continue;
        const bx = state.current.x + c;
        const by = state.current.y + r;
        if (by >= 0 && by < TETRIS_HEIGHT && bx >= 0 && bx < TETRIS_WIDTH) {
          grid[by][bx] = state.current.kind;
        }
      }
    }
    return grid;
  }, [state]);

  return (
    <div className="flex flex-wrap items-start justify-center gap-5" data-testid="tetris-game-panel">
      <div
        role="img"
        aria-label={`Bàn Tetris. Cấp ${state.level}, điểm ${state.score}, đã xóa ${state.linesCleared} hàng.`}
        className="grid w-full max-w-[180px] gap-px rounded-xl border-2 border-slate-800 bg-slate-800 p-1"
        data-testid="tetris-board"
        style={{
          gridTemplateColumns: `repeat(${TETRIS_WIDTH}, minmax(0, 1fr))`,
        }}
      >
        {displayBoard.flatMap((row, r) =>
          row.map((cell, c) => (
            <div
              key={`${r}-${c}`}
              className="aspect-square rounded-[2px]"
              style={{ backgroundColor: cell ? TETROMINO_COLORS[cell] : '#0f172a' }}
            />
          )),
        )}
      </div>

      <div className="flex w-52 flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <GameTableStatus {...table} />
        <div className="flex justify-between">
          <span className="text-slate-600">Điểm số</span>
          <strong className="font-mono-num text-indigo-700">{state.score}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">Hàng đã xóa</span>
          <strong className="font-mono-num text-slate-900">{state.linesCleared}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">Cấp độ</span>
          <strong className="font-mono-num text-slate-900">Lv.{state.level}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-600">Khối tiếp</span>
          <strong style={{ color: TETROMINO_COLORS[state.nextKind] }}>{state.nextKind}</strong>
        </div>
        <button
          type="button"
          disabled={!game}
          onClick={() => {
            if (state.gameOver) table.restart();
            else play({ type: 'toggle' });
          }}
          data-testid="tetris-start-btn"
          className={`min-h-11 rounded-lg bg-indigo-600 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 ${FOCUS_RING}`}
        >
          {state.gameOver ? 'Chơi lại' : running ? 'Tạm dừng' : 'Bắt đầu'}
        </button>
        <div role="group" aria-label="Điều khiển khối Tetris" className="grid grid-cols-2 gap-1.5">
          {pieceControls.map(({ type, label, icon: Icon }) => (
            <button
              key={type}
              type="button"
              disabled={state.gameOver || !game}
              onClick={() => play({ type })}
              className={`flex min-h-11 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-1.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-50 ${type === 'drop' ? 'col-span-2' : ''} ${FOCUS_RING}`}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <p className="border-t border-slate-200 pt-2 text-[11px] leading-relaxed text-slate-600">
          A/D hoặc ◀/▶ di chuyển · W hoặc ▲ xoay · S hoặc ▼ hạ · Space thả nhanh
        </p>
      </div>
    </div>
  );
}
