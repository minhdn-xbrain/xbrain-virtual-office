export const GOMOKU_SIZE = 9;
export const GOMOKU_WIN_LENGTH = 5;

export type GomokuCell = 0 | 1 | 2; // 0 = empty, 1 = player (X), 2 = bot (O)
export type GomokuPlayer = 1 | 2;
export type GomokuBoard = GomokuCell[][];

export interface GomokuMove {
  row: number;
  col: number;
}

export interface GomokuWinResult {
  winner: GomokuPlayer;
  line: Array<[number, number]>;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // main diagonal
  [1, -1], // anti-diagonal
];

export function createGomokuBoard(): GomokuBoard {
  return Array.from({ length: GOMOKU_SIZE }, () =>
    Array.from({ length: GOMOKU_SIZE }, () => 0 as GomokuCell),
  );
}

export function isValidGomokuMove(
  board: GomokuBoard,
  row: number,
  col: number,
): boolean {
  if (row < 0 || row >= GOMOKU_SIZE || col < 0 || col >= GOMOKU_SIZE) {
    return false;
  }
  return board[row][col] === 0;
}

export function applyGomokuMove(
  board: GomokuBoard,
  row: number,
  col: number,
  player: GomokuPlayer,
): GomokuBoard | null {
  if (!isValidGomokuMove(board, row, col)) return null;
  const next = board.map((r) => [...r]);
  next[row][col] = player;
  return next;
}

export function getLegalGomokuMoves(board: GomokuBoard): GomokuMove[] {
  const moves: GomokuMove[] = [];
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      if (board[r][c] === 0) {
        moves.push({ row: r, col: c });
      }
    }
  }
  return moves;
}

/**
 * Checks for 5 consecutive identical stones in horizontal, vertical, diagonal, or anti-diagonal directions.
 */
export function checkGomokuWinner(board: GomokuBoard): GomokuWinResult | null {
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      const mark = board[r][c];
      if (mark === 0) continue;

      for (const [dr, dc] of DIRECTIONS) {
        const line: Array<[number, number]> = [[r, c]];
        let nr = r + dr;
        let nc = c + dc;
        while (
          nr >= 0 &&
          nr < GOMOKU_SIZE &&
          nc >= 0 &&
          nc < GOMOKU_SIZE &&
          board[nr][nc] === mark
        ) {
          line.push([nr, nc]);
          if (line.length === GOMOKU_WIN_LENGTH) {
            return { winner: mark, line };
          }
          nr += dr;
          nc += dc;
        }
      }
    }
  }
  return null;
}

export function isGomokuDraw(board: GomokuBoard): boolean {
  if (checkGomokuWinner(board) !== null) return false;
  for (let r = 0; r < GOMOKU_SIZE; r += 1) {
    for (let c = 0; c < GOMOKU_SIZE; c += 1) {
      if (board[r][c] === 0) return false;
    }
  }
  return true;
}

function evaluatePatternScore(
  board: GomokuBoard,
  row: number,
  col: number,
  player: GomokuPlayer,
): number {
  let score = 0;

  for (const [dr, dc] of DIRECTIONS) {
    let count = 1;
    let openEnds = 0;

    // Forward scan
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < GOMOKU_SIZE && c >= 0 && c < GOMOKU_SIZE && board[r][c] === player) {
      count += 1;
      r += dr;
      c += dc;
    }
    if (r >= 0 && r < GOMOKU_SIZE && c >= 0 && c < GOMOKU_SIZE && board[r][c] === 0) {
      openEnds += 1;
    }

    // Backward scan
    r = row - dr;
    c = col - dc;
    while (r >= 0 && r < GOMOKU_SIZE && c >= 0 && c < GOMOKU_SIZE && board[r][c] === player) {
      count += 1;
      r -= dr;
      c -= dc;
    }
    if (r >= 0 && r < GOMOKU_SIZE && c >= 0 && c < GOMOKU_SIZE && board[r][c] === 0) {
      openEnds += 1;
    }

    if (count >= 5) {
      score += 100_000;
    } else if (count === 4) {
      score += openEnds === 2 ? 12_000 : openEnds === 1 ? 2_200 : 120;
    } else if (count === 3) {
      score += openEnds === 2 ? 1_400 : openEnds === 1 ? 260 : 30;
    } else if (count === 2) {
      score += openEnds === 2 ? 180 : openEnds === 1 ? 45 : 8;
    } else {
      score += openEnds === 2 ? 14 : 4;
    }
  }

  return score;
}

/**
 * Deterministic tactical heuristic bot for 9x9 Gomoku:
 * 1. Take immediate winning move if available.
 * 2. Block opponent's immediate winning move if threatened.
 * 3. Maximize combined offensive + defensive line potential with center control preference.
 * Guaranteed fast (< 1ms) and always returns a legal unoccupied cell when any exists.
 */
export function selectBotGomokuMove(
  board: GomokuBoard,
  botPlayer: GomokuPlayer = 2,
): GomokuMove | null {
  const legalMoves = getLegalGomokuMoves(board);
  if (legalMoves.length === 0) return null;

  const opponent: GomokuPlayer = botPlayer === 2 ? 1 : 2;

  // 1. Immediate win check
  for (const move of legalMoves) {
    const next = applyGomokuMove(board, move.row, move.col, botPlayer);
    if (next && checkGomokuWinner(next)?.winner === botPlayer) {
      return move;
    }
  }

  // 2. Immediate threat block check
  for (const move of legalMoves) {
    const next = applyGomokuMove(board, move.row, move.col, opponent);
    if (next && checkGomokuWinner(next)?.winner === opponent) {
      return move;
    }
  }

  // 3. Heuristic scoring (offense + slightly higher weight on defense against open threats + center bias)
  const center = (GOMOKU_SIZE - 1) / 2;
  let bestMove = legalMoves[0];
  let bestScore = -Infinity;

  for (const move of legalMoves) {
    const attackScore = evaluatePatternScore(board, move.row, move.col, botPlayer);
    const defenseScore = evaluatePatternScore(board, move.row, move.col, opponent);
    const distToCenter = Math.abs(move.row - center) + Math.abs(move.col - center);
    const centerBonus = Math.max(0, 12 - distToCenter * 2);

    const total = attackScore * 1.05 + defenseScore * 1.12 + centerBonus;
    if (total > bestScore) {
      bestScore = total;
      bestMove = move;
    }
  }

  return bestMove;
}
