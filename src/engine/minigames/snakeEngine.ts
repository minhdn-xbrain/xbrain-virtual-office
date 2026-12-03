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

export const SNAKE_GRID_SIZE = 16;

const DIR_DELTA: Record<SnakeDirection, SnakePoint> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE_DIR: Record<SnakeDirection, SnakeDirection> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export function spawnSnakeFood(
  width: number,
  height: number,
  snake: readonly SnakePoint[],
  rng: () => number = Math.random,
): SnakePoint | null {
  const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
  const free: SnakePoint[] = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!occupied.has(`${x},${y}`)) {
        free.push({ x, y });
      }
    }
  }
  if (free.length === 0) return null;
  const idx = Math.floor(Math.max(0, Math.min(0.999999, rng())) * free.length);
  return free[idx];
}

export function createInitialSnakeState(
  width = SNAKE_GRID_SIZE,
  height = SNAKE_GRID_SIZE,
  rng: () => number = Math.random,
): SnakeState {
  const cy = Math.floor(height / 2);
  const cx = Math.floor(width / 2);
  const snake: SnakePoint[] = [
    { x: cx, y: cy },
    { x: cx - 1, y: cy },
    { x: cx - 2, y: cy },
  ];
  const food = spawnSnakeFood(width, height, snake, rng) ?? { x: cx + 3, y: cy };
  return {
    width,
    height,
    snake,
    direction: 'right',
    queuedDirection: null,
    food,
    score: 0,
    movesCount: 0,
    gameOver: false,
    won: false,
  };
}

export function queueSnakeDirection(state: SnakeState, next: SnakeDirection): SnakeState {
  if (state.gameOver) return state;
  if (OPPOSITE_DIR[state.direction] === next) return state;
  return { ...state, queuedDirection: next };
}

export function stepSnakeState(
  state: SnakeState,
  rng: () => number = Math.random,
): SnakeState {
  if (state.gameOver) return state;

  const dir = state.queuedDirection ?? state.direction;
  const delta = DIR_DELTA[dir];
  const head = state.snake[0];
  const nextHead: SnakePoint = { x: head.x + delta.x, y: head.y + delta.y };

  // Wall collision
  if (
    nextHead.x < 0 ||
    nextHead.x >= state.width ||
    nextHead.y < 0 ||
    nextHead.y >= state.height
  ) {
    return {
      ...state,
      direction: dir,
      queuedDirection: null,
      gameOver: true,
    };
  }

  const ateFood = nextHead.x === state.food.x && nextHead.y === state.food.y;
  const bodyToCheck = ateFood ? state.snake : state.snake.slice(0, state.snake.length - 1);

  // Self collision
  if (bodyToCheck.some((seg) => seg.x === nextHead.x && seg.y === nextHead.y)) {
    return {
      ...state,
      direction: dir,
      queuedDirection: null,
      gameOver: true,
    };
  }

  const nextSnake = ateFood
    ? [nextHead, ...state.snake]
    : [nextHead, ...state.snake.slice(0, state.snake.length - 1)];

  if (ateFood) {
    const nextFood = spawnSnakeFood(state.width, state.height, nextSnake, rng);
    if (!nextFood) {
      return {
        ...state,
        snake: nextSnake,
        direction: dir,
        queuedDirection: null,
        score: state.score + 10,
        movesCount: state.movesCount + 1,
        gameOver: true,
        won: true,
      };
    }
    return {
      ...state,
      snake: nextSnake,
      direction: dir,
      queuedDirection: null,
      food: nextFood,
      score: state.score + 10,
      movesCount: state.movesCount + 1,
    };
  }

  return {
    ...state,
    snake: nextSnake,
    direction: dir,
    queuedDirection: null,
    movesCount: state.movesCount + 1,
  };
}
