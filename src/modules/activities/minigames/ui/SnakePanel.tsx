import { useEffect, useMemo, useRef } from 'react';
import type { SnakeDirection } from '../../../../kernel/types/gameSession';
import { inputManager } from '../../../../world/engine/input/InputManager';
import { createInitialSnakeState, SNAKE_GRID_SIZE } from '../domain/snakeEngine';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';
import { GameTableStatus, useGameTable, type CompleteGame } from './useGameTable';

const initial = createInitialSnakeState();

export function SnakePanel({ onComplete }: { onComplete: CompleteGame }) {
  const table = useGameTable('snake', onComplete);
  const { game, play } = table;
  const state = game?.state ?? initial;
  const running = game?.running;
  const latest = useRef(play);
  latest.current = play;
  useEffect(
    () =>
      inputManager.registerScope(
        'minigame-snake',
        'minigame',
        (event, key, type) => {
          if (type !== 'keydown') return false;
          let direction: SnakeDirection | undefined;
          if (key === 'arrowup' || key === 'w') direction = 'up';
          else if (key === 'arrowdown' || key === 's') direction = 'down';
          else if (key === 'arrowleft' || key === 'a') direction = 'left';
          else if (key === 'arrowright' || key === 'd') direction = 'right';
          if (!direction) return false;
          event.preventDefault?.();
          latest.current({ type: direction });
          return true;
        },
        10,
      ),
    [],
  );

  const snakeSet = useMemo(() => {
    const m = new Map<string, number>();
    state.snake.forEach((p, idx) => m.set(`${p.x},${p.y}`, idx));
    return m;
  }, [state.snake]);

  return (
    <div className="flex flex-col items-center gap-3" data-testid="snake-game-panel">
      <GameTableStatus {...table} />
      <div
        role="status"
        className="flex w-full max-w-[360px] items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800"
      >
        <span>
          Điểm: <strong className="font-mono-num text-emerald-700">{state.score}</strong>
        </span>
        <span>
          {state.gameOver ? 'Kết thúc ván!' : running ? 'Đang chơi (WASD / Mũi tên)' : 'Nhấn Bắt đầu hoặc phím mũi tên'}
        </span>
      </div>

      <div
        role="img"
        aria-label={`Bàn rắn săn mồi. Điểm: ${state.score}. ${state.gameOver ? 'Đã kết thúc.' : running ? 'Đang chơi.' : 'Đang chờ.'}`}
        className="grid aspect-square w-full max-w-[319px] gap-px rounded-xl border-2 border-slate-800 bg-slate-800 p-1.5"
        style={{
          gridTemplateColumns: `repeat(${SNAKE_GRID_SIZE}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${SNAKE_GRID_SIZE}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: SNAKE_GRID_SIZE * SNAKE_GRID_SIZE }, (_, i) => {
          const x = i % SNAKE_GRID_SIZE;
          const y = Math.floor(i / SNAKE_GRID_SIZE);
          const key = `${x},${y}`;
          const segIdx = snakeSet.get(key);
          const isFood = state.food.x === x && state.food.y === y;
          return (
            <div
              key={key}
              className={`rounded-[3px] ${
                segIdx === 0
                  ? 'bg-emerald-400'
                  : segIdx !== undefined
                    ? 'bg-emerald-600'
                    : isFood
                      ? 'bg-amber-400'
                      : 'bg-slate-900'
              }`}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          data-testid="snake-start-btn"
          onClick={() => {
            if (state.gameOver) table.restart();
            else play({ type: 'toggle' });
          }}
          className={`min-h-[36px] rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 ${FOCUS_RING}`}
        >
          {state.gameOver ? 'Chơi lại' : running ? 'Tạm dừng' : 'Bắt đầu'}
        </button>
        <div className="flex items-center gap-1" role="group" aria-label="Điều hướng rắn săn mồi">
          {(
            [
              { dir: 'left', label: '◀', aria: 'Rẽ trái (Phím A hoặc Mũi tên trái)' },
              { dir: 'up', label: '▲', aria: 'Đi lên (Phím W hoặc Mũi tên lên)' },
              { dir: 'down', label: '▼', aria: 'Đi xuống (Phím S hoặc Mũi tên xuống)' },
              { dir: 'right', label: '▶', aria: 'Rẽ phải (Phím D hoặc Mũi tên phải)' },
            ] as const
          ).map((b) => (
            <button
              key={b.dir}
              type="button"
              aria-label={b.aria}
              title={b.aria}
              disabled={state.gameOver || !game}
              onClick={() => {
                play({ type: b.dir });
              }}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-100 ${FOCUS_RING}`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
