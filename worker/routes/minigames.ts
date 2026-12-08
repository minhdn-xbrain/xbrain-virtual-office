import { z } from 'zod';
import { canRunOfficeCommand } from '../../shared/office/runtimeCommandPolicy';
import type { Env } from '../env';
import { ApiError, json, readJson } from '../middleware/http';
import { requireSession } from '../services/auth';
import { gameSessionId, operationId } from '../services/commandIntent';
import { CloudflareGameSessions } from '../services/minigames';

async function authorizedGames(request: Request, env: Env) {
  const auth = await requireSession(request, env.DB);
  if (!canRunOfficeCommand(auth.user, 'SUBMIT_GAME_SCORE'))
    throw new ApiError(403, 'COMMAND_FORBIDDEN', 'An employee account is required.');
  return new CloudflareGameSessions(env.DB, auth);
}

export async function startGame(request: Request, env: Env) {
  const games = await authorizedGames(request, env);
  const { gameId, key } = z
    .object({ gameId: z.enum(['gomoku', 'snake', 'tetris', 'memory']), key: operationId })
    .parse(await readJson(request));
  return json({ game: await games.start(gameId, key) });
}

export async function playGame(request: Request, env: Env) {
  const games = await authorizedGames(request, env);
  const { id, sequence, input } = z
    .object({
      id: gameSessionId,
      sequence: z.number().int().min(0).max(100_000),
      input: z.union([
        z.strictObject({ type: z.enum(['poll', 'toggle', 'up', 'down', 'left', 'right', 'drop']) }),
        z.strictObject({
          type: z.literal('cell'),
          row: z.number().int().min(0).max(8),
          col: z.number().int().min(0).max(8),
        }),
        z.strictObject({ type: z.literal('card'), index: z.number().int().min(0).max(15) }),
      ]),
    })
    .parse(await readJson(request));
  return json({ game: await games.play(id, sequence, input) });
}
