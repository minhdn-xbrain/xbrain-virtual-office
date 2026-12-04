import type { GameResultProof, MiniGameId } from '../../../../kernel/types/activity';
import { applyGomokuMove, checkGomokuWinner, createGomokuBoard, isGomokuDraw, selectBotGomokuMove, type GomokuBoard, type GomokuMove } from './gomoku';
import { createInitialMemoryState, flipMemoryCard, resolveMemoryMismatch, type MemoryGameState } from './memoryEngine';
import { createInitialSnakeState, queueSnakeDirection, stepSnakeState, SNAKE_GRID_SIZE, type SnakeState } from './snakeEngine';
import { createInitialTetrisState, hardDropTetrisPiece, moveTetrisPiece, rotateTetrisPiece, tickTetrisGravity, type TetrisState } from './tetrisEngine';

export type GameInput =
  | { type: 'poll' | 'toggle' }
  | { type: 'cell'; row: number; col: number }
  | { type: 'card'; index: number }
  | { type: 'up' | 'down' | 'left' | 'right' | 'drop' };

interface GomokuState {
  board: GomokuBoard;
  lastMove: GomokuMove | null;
  movesCount: number;
}

type GameBoard =
  | { gameId: 'gomoku'; state: GomokuState }
  | { gameId: 'memory'; state: MemoryGameState }
  | { gameId: 'snake'; state: SnakeState }
  | { gameId: 'tetris'; state: TetrisState };

type GameFields = {
  id: string;
  sequence: number;
  running: boolean;
  result: GameResultProof | null;
};

export type GameSessionView = GameFields & GameBoard;
export type GameSession = GameSessionView & {
  startedAt: number;
  expiresAt: number;
  nextTickAt: number;
  inputAt: number;
};

const SESSION_LIFETIME = 45 * 60_000;
const MIN_INPUT_INTERVAL = { gomoku: 220, memory: 160, snake: 50, tetris: 55 };
const SNAKE_TICK = 155;
const gravity = (level: number) => Math.max(180, 560 - (level - 1) * 45);

export function createGameSession(gameId: MiniGameId, now: number, id: string, random: () => number): GameSession {
  const fields = { id, sequence: 0, startedAt: now, expiresAt: now + SESSION_LIFETIME,
    nextTickAt: 0, inputAt: 0, running: false, result: null };
  switch (gameId) {
    case 'gomoku': return { ...fields, gameId, state: { board: createGomokuBoard(), lastMove: null, movesCount: 0 } };
    case 'memory': return { ...fields, gameId, state: createInitialMemoryState(random) };
    case 'snake': return { ...fields, gameId, state: createInitialSnakeState(SNAKE_GRID_SIZE, SNAKE_GRID_SIZE, random) };
    case 'tetris': return { ...fields, gameId, state: createInitialTetrisState(random) };
  }
}

function finish(session: GameSession, now: number, score: number, movesCount: number, outcome: GameResultProof['outcome']): GameSession {
  return { ...session, running: false, result: {
    gameId: session.gameId, clientTimestamp: now, durationMs: now - session.startedAt, score, movesCount, outcome,
  } };
}

export function advanceGame(session: GameSession, input: GameInput, now: number, random: () => number): GameSession | null {
  if (now >= session.expiresAt) return null;
  if (session.result) return session;
  const next = { ...session, sequence: session.sequence + 1 };
  if (input.type !== 'poll') {
    if (now - next.inputAt < MIN_INPUT_INTERVAL[next.gameId]) return session;
    next.inputAt = now;
  }

  switch (next.gameId) {
    case 'gomoku': {
      if (input.type !== 'cell') return input.type === 'poll' ? session : null;
      const { row, col } = input;
      let board = applyGomokuMove(next.state.board, row, col, 1);
      if (!board) return null;
      let lastMove = { row, col };
      const movesCount = next.state.movesCount + 1;
      if (!checkGomokuWinner(board) && !isGomokuDraw(board)) {
        const bot = selectBotGomokuMove(board);
        if (bot) {
          board = applyGomokuMove(board, bot.row, bot.col, 2) ?? board;
          lastMove = bot;
        }
      }
      next.state = { board, lastMove, movesCount };
      const winner = checkGomokuWinner(board)?.winner;
      if (winner === 1) return finish(next, now, Math.max(120, 420 - movesCount * 8), movesCount, 'win');
      if (winner === 2) return finish(next, now, Math.min(90, movesCount * 10), movesCount, 'loss');
      return isGomokuDraw(board) ? finish(next, now, 140, movesCount, 'draw') : next;
    }
    case 'memory': {
      if (input.type !== 'poll' && input.type !== 'card') return null;
      if (next.state.locked && now >= next.nextTickAt) next.state = resolveMemoryMismatch(next.state);
      if (input.type === 'card') {
        if (next.state.locked) return session;
        const state = flipMemoryCard(next.state, input.index);
        if (state === next.state) return null;
        next.state = state;
        if (state.locked) next.nextTickAt = now + 620;
        if (state.completed) return finish(next, now, state.score, state.movesCount, 'win');
      }
      return next.state === session.state ? session : next;
    }
    case 'snake':
    case 'tetris': {
      if (input.type === 'cell' || input.type === 'card' || (next.gameId === 'snake' && input.type === 'drop')) return null;
      for (let ticks = 0; next.running && now >= next.nextTickAt; ticks++) {
        if (ticks >= 256) return null;
        const tickAt = next.nextTickAt;
        if (next.gameId === 'snake') {
          next.state = stepSnakeState(next.state, random);
          next.nextTickAt += SNAKE_TICK;
          if (next.state.gameOver) return finish(next, tickAt, next.state.score, next.state.movesCount, next.state.won ? 'win' : 'complete');
        } else {
          next.state = tickTetrisGravity(next.state, random);
          next.nextTickAt += gravity(next.state.level);
          if (next.state.gameOver) return finish(next, tickAt, next.state.score, next.state.movesCount, 'complete');
        }
      }
      if (input.type === 'poll') return next.state === session.state ? session : next;
      if (input.type === 'toggle' && next.running) return { ...next, running: false };
      if (!next.running) {
        next.running = true;
        next.nextTickAt = now + (next.gameId === 'snake' ? SNAKE_TICK : gravity(next.state.level));
      }
      if (input.type === 'toggle') return next;
      if (next.gameId === 'snake') {
        if (input.type !== 'drop') next.state = queueSnakeDirection(next.state, input.type);
      } else {
        switch (input.type) {
          case 'left': next.state = moveTetrisPiece(next.state, -1, 0); break;
          case 'right': next.state = moveTetrisPiece(next.state, 1, 0); break;
          case 'up': next.state = rotateTetrisPiece(next.state); break;
          case 'down': next.state = tickTetrisGravity(next.state, random); break;
          case 'drop': next.state = hardDropTetrisPiece(next.state, random); break;
        }
        if (next.state.gameOver) return finish(next, now, next.state.score, next.state.movesCount, 'complete');
      }
      return next;
    }
  }
}

export function projectGame({ id, sequence, running, result, gameId, state }: GameSession): GameSessionView {
  if (gameId !== 'memory') return { id, sequence, running, result, gameId, state } as GameSessionView;
  return { id, sequence, running, result, gameId, state: {
    ...state,
    cards: state.cards.map((card, index) => card.flipped || card.matched ? { ...card, id: String(index) } : {
      id: String(index), pairId: '', labelVi: '', accentColor: '', symbol: '', flipped: false, matched: false,
    }),
  } };
}
