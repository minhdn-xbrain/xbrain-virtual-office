import { WORLD_STORAGE_KEY } from './storageSchema';
import { gameEntropy } from '../../../shared/minigames/gameEntropy';
import type { MiniGameId } from '../../kernel/types/activity';
import type { ClockPort } from '../../kernel/ports/ClockPort';
import type { GameSessionPort } from '../../kernel/ports/GameSessionPort';
import { advanceGame, createGameSession, projectGame, type GameSession } from '../../modules/activities/minigames';
import type { GameInput } from '../../kernel/types/gameSession';

type SavedGame = { startKey: string; game: GameSession };
const keyFor = (actorId: string) => `${WORLD_STORAGE_KEY}.games.${actorId}`;

export class LocalGameSessions implements GameSessionPort {
  private readonly volatile = new Map<string, SavedGame[]>();

  constructor(
    private readonly clock: ClockPort,
    private readonly currentActorId: () => string,
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  ) {}

  private read(actorId: string): SavedGame[] {
    if (!this.storage) return this.volatile.get(actorId) ?? [];
    const raw = this.storage.getItem(keyFor(actorId));
    return raw ? (JSON.parse(raw) as SavedGame[]) : [];
  }

  private write(actorId: string, games: SavedGame[]): void {
    if (this.storage) this.storage.setItem(keyFor(actorId), JSON.stringify(games));
    else this.volatile.set(actorId, games);
  }

  async startGame(actorId: string, gameId: MiniGameId, key: string) {
    this.assertActor(actorId);
    const now = this.clock.now(actorId);
    const sessions = this.read(actorId).filter(({ game }) => game.expiresAt > now - 86_400_000);
    const existing = sessions.find(({ startKey }) => startKey === key)?.game;
    if (existing) {
      if (existing.gameId !== gameId) throw new Error('Mã này đã được sử dụng cho trò chơi khác.');
      if (existing.expiresAt <= now) throw new Error('Ván chơi đã hết hạn.');
      return projectGame(existing);
    }
    if (sessions.filter(({ game }) => game.startedAt > now - 60_000).length >= 12)
      throw new Error('Hãy đợi trước khi mở ván mới.');
    const game = createGameSession(gameId, now, gameEntropy.id(), gameEntropy.random);
    this.write(actorId, [...sessions, { startKey: key, game }]);
    return projectGame(game);
  }

  async playGame(actorId: string, sessionId: string, sequence: number, input: GameInput) {
    this.assertActor(actorId);
    const sessions = this.read(actorId);
    const entry = sessions.find(({ game }) => game.id === sessionId);
    if (!entry) throw new Error('Ván chơi không còn khả dụng.');
    if (entry.game.sequence !== sequence) return projectGame(entry.game);
    const next = advanceGame(entry.game, input, this.clock.now(actorId), gameEntropy.random);
    if (!next) throw new Error('Thao tác trò chơi không còn khả dụng.');
    if (entry.game !== next) {
      entry.game = next;
      this.write(actorId, sessions);
    }
    return projectGame(next);
  }

  async completedGame(actorId: string, sessionId: string) {
    const entry = this.read(actorId).find(({ game }) => game.id === sessionId);
    if (!entry || this.currentActorId() !== actorId || entry.game.expiresAt <= this.clock.now(actorId)) return null;
    return entry.game.result;
  }

  clear(): void {
    this.volatile.clear();
  }

  private assertActor(actorId: string): void {
    if (this.currentActorId() !== actorId) throw new Error('Phiên chơi không còn khả dụng.');
  }
}
