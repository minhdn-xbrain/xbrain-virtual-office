import { useEffect, useMemo, useRef, useState } from 'react';
import { inputManager } from '../../../../world/engine/input/InputManager';
import {
  createInitialSnakeState,
  queueSnakeDirection,
  SNAKE_GRID_SIZE,
  stepSnakeState,
  type SnakeDirection,
  type SnakeState,
} from '../domain/snakeEngine';
import type { GameResultProof } from '../../../../kernel/types/activity';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';

export function SnakePanel({
  onSubmitProof,
}: {
  onSubmitProof: (proof: GameResultProof) => Promise<void>;
}) {
  const [state, setState] = useState<SnakeState>(() => createInitialSnakeState());
  const [running, setRunning] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);
  const gameOverRef = useRef<boolean>(false);
  gameOverRef.current = state.gameOver;

  useEffect(() => {
    if (!running || state.gameOver) return;
    const id = window.setInterval(() => {
      setState((prev) => stepSnakeState(prev));
    }, 155);
    return () => window.clearInterval(id);
  }, [running, state.gameOver]);

  useEffect(() => {
    if (!state.gameOver || submittedRef.current) return;
    submittedRef.current = true;
    setRunning(false);
    void onSubmitProof({
      gameId: 'snake',
      score: state.score,
      durationMs: Math.max(1000, Date.now() - startedAtRef.current),
      movesCount: state.movesCount,
      outcome: state.won ? 'win' : 'complete',
      clientTimestamp: Date.now(),
    });
  }, [state.gameOver, state.score, state.movesCount, state.won, onSubmitProof]);

  useEffect(() => {
    return inputManager.registerScope(
      'minigame-snake',
      'minigame',
      (e, k, eventType) => {
        if (eventType !== 'keydown') return false;
        let dir: SnakeDirection | null = null;
        if (k === 'arrowup' || k === 'w') dir = 'up';
        else if (k === 'arrowdown' || k === 's') dir = 'down';
        else if (k === 'arrowleft' || k === 'a') dir = 'left';
        else if (k === 'arrowright' || k === 'd') dir = 'right';
        if (dir === null) return false;
        e.preventDefault?.();
        // Never restart or accept movement inputs after Game Over — require explicit Restart
        if (gameOverRef.current) return true;
        const nextDir = dir;
        setRunning(true);
        setState((prev) => (prev.gameOver ? prev : queueSnakeDirection(prev, nextDir)));
        return true;
      },
      10,
    );
  }, []);

  const handleRestart = () => {
    setState(createInitialSnakeState());
    startedAtRef.current = Date.now();
    submittedRef.current = false;
    setRunning(true);
  };

  const snakeSet = useMemo(() => {
    const m = new Map<string, number>();
    state.snake.forEach((p, idx) => m.set(`${p.x},${p.y}`, idx));
    return m;
  }, [state.snake]);

  return (
    <div className="flex flex-col items-center gap-3" data-testid="snake-game-panel">
      <div className="flex w-full max-w-[360px] items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800">
        <span>
          Điểm: <strong className="font-mono-num text-emerald-700">{state.score}</strong>
        </span>
        <span>
          {state.gameOver
            ? 'Kết thúc ván!'
            : running
              ? 'Đang chơi (WASD / Mũi tên)'
              : 'Nhấn Bắt đầu hoặc phím mũi tên'}
        </span>
      </div>

      <div
        className="grid gap-[1px] rounded-xl border-2 border-slate-800 bg-slate-800 p-1.5"
        style={{
          gridTemplateColumns: `repeat(${SNAKE_GRID_SIZE}, 18px)`,
          gridTemplateRows: `repeat(${SNAKE_GRID_SIZE}, 18px)`,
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
              className={`h-[18px] w-[18px] rounded-[3px] ${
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
            if (state.gameOver) handleRestart();
            else setRunning((r) => !r);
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
              disabled={state.gameOver}
              onClick={() => {
                if (state.gameOver) return;
                setRunning(true);
                setState((prev) => (prev.gameOver ? prev : queueSnakeDirection(prev, b.dir)));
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
