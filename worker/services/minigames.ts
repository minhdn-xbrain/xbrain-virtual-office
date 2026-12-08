import { gameEntropy } from '../../shared/minigames/gameEntropy';
import type { MiniGameId } from '../../src/kernel/types/activity';
import type { GameInput } from '../../src/kernel/types/gameSession';
import {
  advanceGame,
  createGameSession,
  projectGame,
  type GameSession,
} from '../../src/modules/activities/minigames/domain/gameSession';
import { ApiError } from '../middleware/http';
import type { AuthenticatedSession } from './auth';

export class CloudflareGameSessions {
  constructor(
    private readonly db: D1Database,
    private readonly auth: AuthenticatedSession,
  ) {}

  async start(gameId: MiniGameId, key: string) {
    const now = Date.now();
    const { db, auth } = this;
    const session = createGameSession(gameId, now, gameEntropy.id(), gameEntropy.random);
    const existing = db
      .prepare('SELECT payload, authority_id FROM minigame_sessions WHERE player_id = ? AND start_key = ?')
      .bind(auth.user.id, key);
    const lookup = () => existing.first<{ payload: string; authority_id: string }>();
    let row = await lookup();
    if (!row) {
      try {
        await db.batch([
          db
            .prepare(
              'DELETE FROM minigame_sessions WHERE id IN (SELECT id FROM minigame_sessions WHERE expires_at < ? LIMIT 32)',
            )
            .bind(now - 86_400_000),
          db
            .prepare(
              `INSERT INTO minigame_sessions
            (id, player_id, authority_id, start_key, game_id, started_at, expires_at, payload)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(player_id, start_key) DO NOTHING`,
            )
            .bind(
              session.id,
              auth.user.id,
              auth.tokenHash,
              key,
              gameId,
              now,
              session.expiresAt,
              JSON.stringify(session),
            ),
        ]);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes('MINIGAME_START_RATE')) throw error;
        row = await lookup();
        if (!row) throw new ApiError(429, 'GAME_START_RATE', 'Please wait before starting another game.');
      }
      row ??= await lookup();
    }
    if (!row) throw new Error('Game session was not stored');
    const saved = JSON.parse(row.payload) as GameSession;
    if (row.authority_id !== auth.tokenHash || saved.gameId !== gameId) {
      throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This key belongs to a different game.');
    }
    if (saved.expiresAt <= now) throw new ApiError(422, 'GAME_EXPIRED', 'This game has expired.');
    return projectGame(saved);
  }

  private async read(id: string): Promise<GameSession | null> {
    const value = await this.db
      .prepare(
        'SELECT payload FROM minigame_sessions WHERE id = ? AND player_id = ? AND authority_id = ? AND expires_at > ?',
      )
      .bind(id, this.auth.user.id, this.auth.tokenHash, Date.now())
      .first<string>('payload');
    return value ? (JSON.parse(value) as GameSession) : null;
  }

  async play(id: string, sequence: number, input: GameInput) {
    const current = await this.read(id);
    if (!current) throw new ApiError(422, 'GAME_EXPIRED', 'This game session is unavailable.');
    if (sequence !== current.sequence) return projectGame(current);
    const next = advanceGame(current, input, Date.now(), gameEntropy.random);
    if (!next) throw new ApiError(422, 'GAME_INPUT_REJECTED', 'This move is unavailable.');
    if (next === current) return projectGame(current);
    const write = await this.db
      .prepare(
        'UPDATE minigame_sessions SET payload = ?, sequence = ? WHERE id = ? AND sequence = ? AND expires_at > ?',
      )
      .bind(JSON.stringify(next), next.sequence, id, current.sequence, Date.now())
      .run();
    if (write.meta.changes) return projectGame(next);
    const latest = await this.read(id);
    if (!latest) throw new ApiError(422, 'GAME_EXPIRED', 'This game session is unavailable.');
    return projectGame(latest);
  }

  async completedGame(id: string) {
    return (await this.read(id))?.result ?? null;
  }
}
