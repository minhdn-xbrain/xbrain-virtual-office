import type { MiniGameId } from '../types/activity';
import type { GameInput, GameSessionView } from '../../modules/activities/minigames/domain/gameSession';

export interface GameSessionPort {
  startGame(actorId: string, gameId: MiniGameId, operationId: string): Promise<GameSessionView>;
  playGame(actorId: string, sessionId: string, sequence: number, input: GameInput): Promise<GameSessionView>;
}
