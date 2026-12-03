import { useEffect, useMemo, useRef, useState } from 'react';
import { inputManager } from '../../../../world/engine/input/InputManager';
import {
  createInitialTetrisState,
  hardDropTetrisPiece,
  moveTetrisPiece,
  rotateTetrisPiece,
  TETRIS_HEIGHT,
  TETRIS_WIDTH,
  TETROMINO_COLORS,
  tickTetrisGravity,
  type TetrisState,
} from '../domain/tetrisEngine';
import type { GameResultProof } from '../../../../kernel/types/activity';
import { FOCUS_RING } from '../../../../ui/hud/hudTheme';

export function TetrisPanel({
  onSubmitProof,
}: {
  onSubmitProof: (proof: GameResultProof) => Promise<void>;
}) {
  const [state, setState] = useState<TetrisState>(() => createInitialTetrisState());
  const [running, setRunning] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);
  const gameOverRef = useRef<boolean>(false);
  gameOverRef.current = state.gameOver;

  useEffect(() => {
    if (!running || state.gameOver) return;
    const ms = Math.max(180, 560 - (state.level - 1) * 45);
    const id = window.setInterval(() => {
      setState((prev) => tickTetrisGravity(prev));
    }, ms);
    return () => window.clearInterval(id);
  }, [running, state.gameOver, state.level]);

  useEffect(() => {
    if (!state.gameOver || submittedRef.current) return;
    submittedRef.current = true;
    setRunning(false);
    void onSubmitProof({
      gameId: 'tetris',
      score: state.score,
      durationMs: Math.max(1000, Date.now() - startedAtRef.current),
      movesCount: state.movesCount,
      outcome: 'complete',
      clientTimestamp: Date.now(),
    });
  }, [state.gameOver, state.score, state.movesCount, onSubmitProof]);

  useEffect(() => {
    return inputManager.registerScope(
      'minigame-tetris',
      'minigame',
      (e, k, eventType) => {
        if (eventType !== 'keydown') return false;
        const isTetrisKey =
          k === 'arrowleft' ||
          k === 'a' ||
          k === 'arrowright' ||
          k === 'd' ||
          k === 'arrowdown' ||
          k === 's' ||
          k === 'arrowup' ||
          k === 'w' ||
          k === ' ';
        if (!isTetrisKey) return false;

        e.preventDefault?.();
        // Never restart running loop after Game Over — require explicit Restart button
        if (gameOverRef.current) return true;

        setRunning(true);
        if (k === 'arrowleft' || k === 'a') {
          setState((prev) => (prev.gameOver ? prev : moveTetrisPiece(prev, -1, 0)));
        } else if (k === 'arrowright' || k === 'd') {
          setState((prev) => (prev.gameOver ? prev : moveTetrisPiece(prev, 1, 0)));
        } else if (k === 'arrowdown' || k === 's') {
          setState((prev) => (prev.gameOver ? prev : tickTetrisGravity(prev)));
        } else if (k === 'arrowup' || k === 'w') {
          setState((prev) => (prev.gameOver ? prev : rotateTetrisPiece(prev)));
        } else if (k === ' ') {
          setState((prev) => (prev.gameOver ? prev : hardDropTetrisPiece(prev)));
        }
        return true;
      },
      10,
    );
  }, []);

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

  const handleRestart = () => {
    setState(createInitialTetrisState());
    startedAtRef.current = Date.now();
    submittedRef.current = false;
    setRunning(true);
  };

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
          <strong className="text-slate-800">Phím điều khiển:</strong> A/D hoặc ◀/▶ di chuyển · W hoặc ▲ xoay · S hạ nhanh · Space thả rơi
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => {
              if (state.gameOver) handleRestart();
              else setRunning((r) => !r);
            }}
            data-testid="tetris-start-btn"
            className={`min-h-[36px] rounded-lg bg-indigo-600 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-700 ${FOCUS_RING}`}
          >
            {state.gameOver ? 'Chơi lại' : running ? 'Tạm dừng' : 'Bắt đầu'}
          </button>
          <button
            type="button"
            disabled={state.gameOver}
            onClick={() => {
              if (state.gameOver) return;
              setRunning(true);
              setState((prev) => (prev.gameOver ? prev : hardDropTetrisPiece(prev)));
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
