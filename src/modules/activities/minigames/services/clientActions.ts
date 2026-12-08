import { BRAND } from '../../../../kernel/config/brand';
import { gameEntropy } from '../../../../../shared/minigames/gameEntropy';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';
import type { GameInput } from '../../../../kernel/types/gameSession';
import type { MiniGameId } from '../../../../kernel/types/activity';
import { advanceGame, createGameSession, projectGame, type GameSession } from '../domain/gameSession';

function gameStartKey(actorId: string, gameId: MiniGameId, initial: string, reuse: boolean): string {
  try {
    const storageKey = `${BRAND.storagePrefix}.game-start.${actorId}.${gameId}`;
    const saved = reuse && sessionStorage.getItem(storageKey);
    if (saved) return saved;
    sessionStorage.setItem(storageKey, initial);
  } catch {
    // The mounted panel retains its key when session storage is unavailable.
  }
  return initial;
}

export function createMinigamesActions(resolveClient: () => OfficeClientPort) {
  return {
    openGame(gameId: MiniGameId, key: string, resume = false) {
      const client = resolveClient();
      const user = client.session();
      if (!user || !client.identity.hasPermission(user.id, 'minigame.play'))
        throw new Error('Trò chơi không khả dụng.');
      const games = client.identity.hasPermission(user.id, 'economy.earn') ? client.games?.() : undefined;
      if (user.accountType === 'employee' && !games) throw new Error('Không thể kết nối trò chơi.');
      const startKey = games ? gameStartKey(user.id, gameId, key, resume) : key;
      let practice: GameSession | undefined;
      const active = () => client.session() === user;
      const guarded = async <T>(operation: () => Promise<T>): Promise<T> => {
        if (!active()) throw new Error('Phiên đăng nhập đã thay đổi.');
        const value = await operation();
        if (!active()) throw new Error('Phiên đăng nhập đã thay đổi.');
        return value;
      };
      return {
        ranked: Boolean(games),
        start: () =>
          guarded(async () => {
            if (games) return games.startGame(user.id, gameId, startKey);
            practice ??= createGameSession(gameId, client.clock.now(user.id), gameEntropy.id(), gameEntropy.random);
            return projectGame(practice);
          }),
        play: (id: string, sequence: number, input: GameInput) =>
          guarded(async () => {
            if (games) return games.playGame(user.id, id, sequence, input);
            const next = practice && advanceGame(practice, input, client.clock.now(user.id), gameEntropy.random);
            if (!next) throw new Error('Ván chơi không còn khả dụng.');
            practice = next;
            return projectGame(next);
          }),
      };
    },

    async submitGameResult(sessionId: string) {
      const client = resolveClient();
      const actorId = client.session()?.id ?? client.profile().playerId;
      const result = await client.submit(
        {
          type: 'SUBMIT_GAME_SCORE',
          payload: { sessionId },
          playerId: actorId,
          idempotencyKey: `game:${sessionId}`,
          clientTimestamp: client.clock.now(actorId),
        },
        actorId,
      );
      if (result.ok && !result.deduplicated && result.coinsDelta && result.coinsDelta > 0) {
        client.play(actorId, 'playCoinEarned');
      }
      return result;
    },
  };
}
