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

export const TETRIS_WIDTH = 10;
export const TETRIS_HEIGHT = 20;

export const TETROMINO_COLORS: Record<TetrominoKind, string> = {
  I: '#06b6d4',
  O: '#eab308',
  T: '#a855f7',
  S: '#22c55e',
  Z: '#ef4444',
  J: '#3b82f6',
  L: '#f97316',
};

const SHAPES: Record<TetrominoKind, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

const KINDS: readonly TetrominoKind[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

export function pickRandomTetromino(rng: () => number = Math.random): TetrominoKind {
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * KINDS.length);
  return KINDS[idx];
}

export function createEmptyTetrisBoard(
  width = TETRIS_WIDTH,
  height = TETRIS_HEIGHT,
): (TetrominoKind | null)[][] {
  return Array.from({ length: height }, () => Array<TetrominoKind | null>(width).fill(null));
}

export function cloneShape(kind: TetrominoKind): number[][] {
  return SHAPES[kind].map((row) => [...row]);
}

export function spawnTetromino(kind: TetrominoKind, width = TETRIS_WIDTH): ActiveTetromino {
  const matrix = cloneShape(kind);
  return {
    kind,
    x: Math.floor((width - matrix[0].length) / 2),
    y: 0,
    matrix,
  };
}

export function rotateMatrixCW(matrix: number[][]): number[][] {
  const n = matrix.length;
  const out = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      out[c][n - 1 - r] = matrix[r][c];
    }
  }
  return out;
}

export function canPlaceTetromino(
  board: (TetrominoKind | null)[][],
  piece: ActiveTetromino,
): boolean {
  const h = board.length;
  const w = board[0].length;
  for (let r = 0; r < piece.matrix.length; r += 1) {
    for (let c = 0; c < piece.matrix[r].length; c += 1) {
      if (!piece.matrix[r][c]) continue;
      const bx = piece.x + c;
      const by = piece.y + r;
      if (bx < 0 || bx >= w || by >= h) return false;
      if (by >= 0 && board[by][bx] !== null) return false;
    }
  }
  return true;
}

export function createInitialTetrisState(
  rng: () => number = Math.random,
): TetrisState {
  const board = createEmptyTetrisBoard();
  const firstKind = pickRandomTetromino(rng);
  const nextKind = pickRandomTetromino(rng);
  return {
    width: TETRIS_WIDTH,
    height: TETRIS_HEIGHT,
    board,
    current: spawnTetromino(firstKind, TETRIS_WIDTH),
    nextKind,
    score: 0,
    linesCleared: 0,
    level: 1,
    movesCount: 0,
    gameOver: false,
  };
}

export function moveTetrisPiece(state: TetrisState, dx: number, dy: number): TetrisState {
  if (state.gameOver) return state;
  const candidate: ActiveTetromino = {
    ...state.current,
    x: state.current.x + dx,
    y: state.current.y + dy,
  };
  if (!canPlaceTetromino(state.board, candidate)) {
    return state;
  }
  return {
    ...state,
    current: candidate,
    movesCount: state.movesCount + 1,
  };
}

export function rotateTetrisPiece(state: TetrisState): TetrisState {
  if (state.gameOver || state.current.kind === 'O') return state;
  const rotated = rotateMatrixCW(state.current.matrix);
  const kicks = [0, -1, 1, -2, 2];
  for (const offset of kicks) {
    const candidate: ActiveTetromino = {
      ...state.current,
      x: state.current.x + offset,
      matrix: rotated,
    };
    if (canPlaceTetromino(state.board, candidate)) {
      return {
        ...state,
        current: candidate,
        movesCount: state.movesCount + 1,
      };
    }
  }
  return state;
}

export function lockAndClearTetris(
  state: TetrisState,
  rng: () => number = Math.random,
  bonusPoints = 0,
): TetrisState {
  const nextBoard = state.board.map((row) => [...row]);
  for (let r = 0; r < state.current.matrix.length; r += 1) {
    for (let c = 0; c < state.current.matrix[r].length; c += 1) {
      if (!state.current.matrix[r][c]) continue;
      const bx = state.current.x + c;
      const by = state.current.y + r;
      if (by >= 0 && by < state.height && bx >= 0 && bx < state.width) {
        nextBoard[by][bx] = state.current.kind;
      }
    }
  }

  // Clear complete rows
  const surviving: (TetrominoKind | null)[][] = [];
  let cleared = 0;
  for (let r = 0; r < state.height; r += 1) {
    if (nextBoard[r].every((cell) => cell !== null)) {
      cleared += 1;
    } else {
      surviving.push(nextBoard[r]);
    }
  }
  while (surviving.length < state.height) {
    surviving.unshift(Array<TetrominoKind | null>(state.width).fill(null));
  }

  const lineScores = [0, 100, 300, 500, 800];
  const earned = (lineScores[cleared] ?? cleared * 200) * state.level + bonusPoints + 10;
  const totalLines = state.linesCleared + cleared;
  const nextLevel = Math.min(10, Math.floor(totalLines / 5) + 1);

  const spawned = spawnTetromino(state.nextKind, state.width);
  const nextKind = pickRandomTetromino(rng);
  const isBlocked = !canPlaceTetromino(surviving, spawned);

  return {
    ...state,
    board: surviving,
    current: spawned,
    nextKind,
    score: state.score + earned,
    linesCleared: totalLines,
    level: nextLevel,
    movesCount: state.movesCount + 1,
    gameOver: isBlocked,
  };
}

export function tickTetrisGravity(
  state: TetrisState,
  rng: () => number = Math.random,
): TetrisState {
  if (state.gameOver) return state;
  const downCandidate: ActiveTetromino = {
    ...state.current,
    y: state.current.y + 1,
  };
  if (canPlaceTetromino(state.board, downCandidate)) {
    return { ...state, current: downCandidate };
  }
  return lockAndClearTetris(state, rng, 0);
}

export function hardDropTetrisPiece(
  state: TetrisState,
  rng: () => number = Math.random,
): TetrisState {
  if (state.gameOver) return state;
  let dropped = state.current;
  let dist = 0;
  while (
    canPlaceTetromino(state.board, {
      ...dropped,
      y: dropped.y + 1,
    })
  ) {
    dropped = { ...dropped, y: dropped.y + 1 };
    dist += 1;
  }
  return lockAndClearTetris({ ...state, current: dropped }, rng, dist * 2);
}
