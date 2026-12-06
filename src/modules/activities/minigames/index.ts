import { lazy } from 'react';

export {
  GOMOKU_SIZE,
  createGomokuBoard,
  isValidGomokuMove,
  applyGomokuMove,
  checkGomokuWinner,
  isGomokuDraw,
  selectBotGomokuMove,
} from './domain/gomoku';
export { mergeLeaderboardScore, createSeededNpcLeaderboards } from './domain/leaderboard';
export { createInitialMemoryState, flipMemoryCard, resolveMemoryMismatch } from './domain/memoryEngine';
export { createInitialSnakeState, queueSnakeDirection, stepSnakeState } from './domain/snakeEngine';
export {
  createInitialTetrisState,
  moveTetrisPiece,
  rotateTetrisPiece,
  tickTetrisGravity,
  hardDropTetrisPiece,
} from './domain/tetrisEngine';
export { advanceGame, createGameSession, projectGame, type GameSession } from './domain/gameSession';
export { minigamesCommands } from './services/commands';
export { connectMinigamesClient, useMinigamesStore } from './store/useMinigamesStore';

export const LazyGameCenterModal = lazy(() => import('./ui/GameCenterModal'));
