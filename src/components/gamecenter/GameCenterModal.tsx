import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Grid3X3, RotateCcw, Trophy, X } from 'lucide-react';
import {
  DAILY_GAME_COIN_CAP,
  getGameCooldownRemainingMs,
  getMiniGameLabelVi,
  normalizeDailyCaps,
} from '../../engine/economyEngine';
import {
  applyGomokuMove,
  checkGomokuWinner,
  createGomokuBoard,
  GOMOKU_SIZE,
  isGomokuDraw,
  selectBotGomokuMove,
  type GomokuBoard,
  type GomokuMove,
} from '../../engine/gomoku';
import {
  createInitialMemoryState,
  flipMemoryCard,
  resolveMemoryMismatch,
  type MemoryGameState,
} from '../../engine/minigames/memoryEngine';
import {
  createInitialSnakeState,
  queueSnakeDirection,
  SNAKE_GRID_SIZE,
  stepSnakeState,
  type SnakeDirection,
  type SnakeState,
} from '../../engine/minigames/snakeEngine';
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
} from '../../engine/minigames/tetrisEngine';
import { useEconomyStore } from '../../store/useEconomyStore';
import { useGameStore } from '../../store/useGameStore';
import type { GameResultProof, MiniGameId } from '../../types/v2';

interface RewardBannerState {
  grantedOc: number;
  messageVi: string;
}

function GomokuPanel({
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
    <div className="flex flex-col items-center gap-3">
      <div
        data-testid="gomoku-status"
        className={`flex w-full max-w-[420px] items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold ${
          winResult?.winner === 1
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
            : winResult?.winner === 2
              ? 'border-rose-300 bg-rose-50 text-rose-800'
              : 'border-slate-200 bg-white text-slate-700'
        }`}
      >
        <span>{statusText}</span>
        <span className="font-mono-num text-[11px] text-slate-500">Nước: {movesCount}</span>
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
                disabled={isFinished || turn !== 1 || cell !== 0}
                onClick={() => handleCellClick(r, c)}
                className={`flex h-9 w-9 items-center justify-center rounded-md border text-sm font-extrabold transition-colors ${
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

      <button
        type="button"
        data-testid="gomoku-restart"
        onClick={handleRestart}
        className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Ván mới
      </button>
    </div>
  );
}

function SnakePanel({
  onSubmitProof,
}: {
  onSubmitProof: (proof: GameResultProof) => Promise<void>;
}) {
  const [state, setState] = useState<SnakeState>(() => createInitialSnakeState());
  const [running, setRunning] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.key) return;
      const k = e.key.toLowerCase();
      let dir: SnakeDirection | null = null;
      if (k === 'arrowup' || k === 'w') dir = 'up';
      else if (k === 'arrowdown' || k === 's') dir = 'down';
      else if (k === 'arrowleft' || k === 'a') dir = 'left';
      else if (k === 'arrowright' || k === 'd') dir = 'right';
      if (dir) {
        e.preventDefault();
        setRunning(true);
        setState((prev) => queueSnakeDirection(prev, dir!));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
      <div className="flex w-full max-w-[360px] items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">
        <span>
          Điểm: <strong className="text-emerald-700">{state.score}</strong>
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

      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="snake-start-btn"
          onClick={() => {
            if (state.gameOver) handleRestart();
            else setRunning((r) => !r);
          }}
          className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          {state.gameOver ? 'Chơi lại' : running ? 'Tạm dừng' : 'Bắt đầu'}
        </button>
        <div className="flex items-center gap-1">
          {(
            [
              { dir: 'left', label: '◀' },
              { dir: 'up', label: '▲' },
              { dir: 'down', label: '▼' },
              { dir: 'right', label: '▶' },
            ] as const
          ).map((b) => (
            <button
              key={b.dir}
              type="button"
              onClick={() => {
                setRunning(true);
                setState((prev) => queueSnakeDirection(prev, b.dir));
              }}
              className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function TetrisPanel({
  onSubmitProof,
}: {
  onSubmitProof: (proof: GameResultProof) => Promise<void>;
}) {
  const [state, setState] = useState<TetrisState>(() => createInitialTetrisState());
  const [running, setRunning] = useState(false);
  const startedAtRef = useRef<number>(Date.now());
  const submittedRef = useRef<boolean>(false);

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.key) return;
      const k = e.key.toLowerCase();
      if (k === 'arrowleft' || k === 'a') {
        e.preventDefault();
        setRunning(true);
        setState((prev) => moveTetrisPiece(prev, -1, 0));
      } else if (k === 'arrowright' || k === 'd') {
        e.preventDefault();
        setRunning(true);
        setState((prev) => moveTetrisPiece(prev, 1, 0));
      } else if (k === 'arrowdown' || k === 's') {
        e.preventDefault();
        setRunning(true);
        setState((prev) => tickTetrisGravity(prev));
      } else if (k === 'arrowup' || k === 'w') {
        e.preventDefault();
        setRunning(true);
        setState((prev) => rotateTetrisPiece(prev));
      } else if (k === ' ') {
        e.preventDefault();
        setRunning(true);
        setState((prev) => hardDropTetrisPiece(prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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

      <div className="flex w-48 flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
        <div className="flex justify-between">
          <span className="text-slate-500">Điểm số</span>
          <strong className="text-indigo-700">{state.score}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Hàng đã xóa</span>
          <strong>{state.linesCleared}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Cấp độ</span>
          <strong>Lv.{state.level}</strong>
        </div>
        <div className="flex justify-between">
          <span className="text-slate-500">Khối tiếp</span>
          <strong style={{ color: TETROMINO_COLORS[state.nextKind] }}>{state.nextKind}</strong>
        </div>
        <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-500">
          A/D: Trái phải · W: Xoay · S: Hạ nhanh · Space: Thả rơi
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => {
              if (state.gameOver) handleRestart();
              else setRunning((r) => !r);
            }}
            data-testid="tetris-start-btn"
            className="rounded-lg bg-indigo-600 px-2.5 py-1.5 font-semibold text-white hover:bg-indigo-700"
          >
            {state.gameOver ? 'Chơi lại' : running ? 'Tạm dừng' : 'Bắt đầu'}
          </button>
          <button
            type="button"
            onClick={() => {
              setRunning(true);
              setState((prev) => hardDropTetrisPiece(prev));
            }}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
          >
            Thả nhanh
          </button>
        </div>
      </div>
    </div>
  );
}

function MemoryPanel({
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
      <div className="flex w-full max-w-[380px] items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700">
        <span>
          Đã ghép: <strong className="text-emerald-700">{state.matchesFound}/{state.totalPairs}</strong>
        </span>
        <span>Lượt lật: {state.movesCount}</span>
        <span>Điểm: {state.score}</span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {state.cards.map((card, idx) => {
          const revealed = card.flipped || card.matched;
          return (
            <button
              key={card.id}
              type="button"
              data-testid={`memory-card-${idx}`}
              disabled={revealed || state.locked}
              onClick={() => setState((prev) => flipMemoryCard(prev, idx))}
              className={`flex h-20 w-20 flex-col items-center justify-center rounded-xl border-2 text-xs font-bold transition-all ${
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
        className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        Xáo bài chơi lại
      </button>
    </div>
  );
}

export const GameCenterModal: React.FC = () => {
  const closeActiveModal = useGameStore((s) => s.closeActiveModal);
  const nickname = useGameStore((s) => s.nickname);

  const profile = useEconomyStore((s) => s.profile);
  const world = useEconomyStore((s) => s.world);
  const activeGameTab = useEconomyStore((s) => s.activeGameTab);
  const setActiveGameTab = useEconomyStore((s) => s.setActiveGameTab);
  const submitGameResult = useEconomyStore((s) => s.submitGameResult);

  const [rewardBanner, setRewardBanner] = useState<RewardBannerState | null>(null);
  const [boardFilter, setBoardFilter] = useState<MiniGameId>('gomoku');
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const normalizedCaps = useMemo(
    () => normalizeDailyCaps(profile.dailyCaps, nowTick),
    [profile.dailyCaps, nowTick],
  );

  const currentCooldownSec = useMemo(() => {
    if (activeGameTab === 'leaderboard') return 0;
    const ms = getGameCooldownRemainingMs(normalizedCaps, activeGameTab, nowTick);
    return Math.ceil(ms / 1000);
  }, [normalizedCaps, activeGameTab, nowTick]);

  const handleSubmitProof = useCallback(
    async (proof: GameResultProof) => {
      const res = await submitGameResult(proof, nickname || 'Bạn');
      const evalMeta = res.meta?.rewardEvaluation as
        | { grantedOc: number; reasonVi: string }
        | undefined;
      if (evalMeta) {
        setRewardBanner({
          grantedOc: evalMeta.grantedOc,
          messageVi: evalMeta.reasonVi,
        });
      }
    },
    [submitGameResult, nickname],
  );

  const capPct = Math.min(100, Math.round((normalizedCaps.gameCoinsEarned / DAILY_GAME_COIN_CAP) * 100));

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="game-center-modal"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeActiveModal();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-[#fbfaf7] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-800">
              <Grid3X3 className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Trung tâm Game A06 Arcade
              </h2>
              <p className="text-xs text-slate-500">
                Giải trí giờ nghỉ &amp; nhận thưởng Office Coins (OC) mỗi ngày
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
              {profile.walletBalance.toLocaleString('vi-VN')} OC
            </div>
            <button
              type="button"
              data-testid="close-gamecenter-btn"
              onClick={closeActiveModal}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Daily Cap Bar & Cooldown */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-5 py-2 text-xs">
          <div className="flex flex-1 items-center gap-2.5">
            <span className="font-semibold text-slate-700 whitespace-nowrap" data-testid="daily-cap-label">
              Đã nhận {normalizedCaps.gameCoinsEarned} / {DAILY_GAME_COIN_CAP} OC hôm nay
            </span>
            <div className="h-2 w-36 overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-amber-500 transition-all"
                style={{ width: `${capPct}%` }}
              />
            </div>
          </div>
          {currentCooldownSec > 0 && (
            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              Hồi thưởng sau {currentCooldownSec}s
            </span>
          )}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-5 py-2">
          {(
            [
              { id: 'gomoku', label: 'Cờ Caro 9×9' },
              { id: 'snake', label: 'Snake' },
              { id: 'tetris', label: 'Tetris' },
              { id: 'memory', label: 'Lật Thẻ' },
              { id: 'leaderboard', label: 'Bảng xếp hạng' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-testid={`gamecenter-tab-${tab.id}`}
              onClick={() => {
                setRewardBanner(null);
                setActiveGameTab(tab.id);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeGameTab === tab.id
                  ? 'bg-[#223042] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Reward Feedback Banner */}
        {rewardBanner && (
          <div
            data-testid="game-reward-banner"
            className={`mx-5 mt-3 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              rewardBanner.grantedOc > 0
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {rewardBanner.messageVi}
          </div>
        )}

        {/* Active Game or Leaderboard */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {activeGameTab === 'gomoku' && <GomokuPanel onSubmitProof={handleSubmitProof} />}
          {activeGameTab === 'snake' && <SnakePanel onSubmitProof={handleSubmitProof} />}
          {activeGameTab === 'tetris' && <TetrisPanel onSubmitProof={handleSubmitProof} />}
          {activeGameTab === 'memory' && <MemoryPanel onSubmitProof={handleSubmitProof} />}

          {activeGameTab === 'leaderboard' && (
            <div className="space-y-3" data-testid="gamecenter-leaderboard">
              <div className="flex flex-wrap gap-1.5">
                {(['gomoku', 'snake', 'tetris', 'memory'] as const).map((gid) => (
                  <button
                    key={gid}
                    type="button"
                    onClick={() => setBoardFilter(gid)}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                      boardFilter === gid
                        ? 'border-teal-600 bg-teal-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {getMiniGameLabelVi(gid)}
                  </button>
                ))}
              </div>

              <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {(world.leaderboards[boardFilter] ?? []).map((entry, index) => (
                  <div
                    key={entry.playerId}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                          index === 0
                            ? 'bg-amber-100 text-amber-800'
                            : index === 1
                              ? 'bg-slate-200 text-slate-700'
                              : index === 2
                                ? 'bg-orange-100 text-orange-800'
                                : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span className="font-bold text-slate-900">{entry.playerName}</span>
                      {entry.isNpc && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          Đồng nghiệp
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 font-mono-num font-bold text-slate-800">
                      {index === 0 && <Trophy className="h-3.5 w-3.5 text-amber-500" />}
                      <span>{entry.score.toLocaleString('vi-VN')} điểm</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default GameCenterModal;
