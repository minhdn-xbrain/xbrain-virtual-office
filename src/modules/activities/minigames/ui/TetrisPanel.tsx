import { useEffect, useMemo, useRef } from 'react';
import { inputManager } from '../../../../world/engine/input/InputManager';
import { createInitialTetrisState, TETRIS_HEIGHT, TETRIS_WIDTH, TETROMINO_COLORS } from '../domain/tetrisEngine';
import type { GameInput } from '../../../../kernel/types/gameSession';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { GameTableStatus, useGameTable, type CompleteGame } from './useGameTable';

const initial = createInitialTetrisState();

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
        className="grid gap-[1px] rounded-xl border-2 border-slate-800 bg-slate-800 p-1"
        style={{
          gridTemplateColumns: `repeat(${TETRIS_WIDTH}, 16px)`,
          gridTemplateRows: `repeat(${TETRIS_HEIGHT}, 16px)`,
        }}
      >
        {displayBoard.flatMap((row, r) =>
          row.map((cell, c) => (
            <div
              key={`${r}-${c}`}
              className="h-[16px] w-[16px] rounded-[2px]"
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
        <div className="border-t border-slate-200 pt-2 text-[11px] leading-relaxed text-slate-600">
          <strong className="text-slate-800">Phím điều khiển:</strong> A/D hoặc ◀/▶ di chuyển · W hoặc ▲ xoay · S hạ
          nhanh · Space thả rơi
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => {
              if (state.gameOver) table.restart();
              else play({ type: 'toggle' });
            }}
            data-testid="tetris-start-btn"
            className={`min-h-[36px] rounded-lg bg-indigo-600 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-700 ${FOCUS_RING}`}
          >
            {state.gameOver ? 'Chơi lại' : running ? 'Tạm dừng' : 'Bắt đầu'}
          </button>
          <button
            type="button"
            disabled={state.gameOver || !game}
            onClick={() => {
              play({ type: 'drop' });
            }}
            className={`min-h-[36px] rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
          >
            Thả nhanh
          </button>
        </div>
      </div>
    </div>
  );
}
