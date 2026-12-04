import type { GameResultProof } from './activity';

export type GomokuCell = 0 | 1 | 2; // 0 = empty, 1 = player (X), 2 = bot (O)
export type GomokuPlayer = 1 | 2;
export type GomokuBoard = GomokuCell[][];

export interface GomokuMove {
  row: number;
  col: number;
}

export interface MemoryCard {
  id: string;
  pairId: string;
  labelVi: string;
  accentColor: string;
  symbol: string;
  flipped: boolean;
  matched: boolean;
}

export interface MemoryGameState {
  cards: MemoryCard[];
  flippedIndices: number[];
  movesCount: number;
  matchesFound: number;
  totalPairs: number;
  score: number;
  locked: boolean;
  completed: boolean;
}

export type SnakeDirection = 'up' | 'down' | 'left' | 'right';

export interface SnakePoint {
  x: number;
  y: number;
}

export interface SnakeState {
  width: number;
  height: number;
  snake: SnakePoint[];
  direction: SnakeDirection;
  queuedDirection: SnakeDirection | null;
  food: SnakePoint;
  score: number;
  movesCount: number;
  gameOver: boolean;
  won: boolean;
}

export type TetrominoKind = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';

export interface ActiveTetromino {
  kind: TetrominoKind;
  x: number;
  y: number;
  matrix: number[][];
}

export interface TetrisState {
  width: number;
  height: number;
  board: (TetrominoKind | null)[][];
  current: ActiveTetromino;
  nextKind: TetrominoKind;
  score: number;
  linesCleared: number;
  level: number;
  movesCount: number;
  gameOver: boolean;
}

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
