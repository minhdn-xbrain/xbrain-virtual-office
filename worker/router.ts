import { ZodError } from 'zod';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../src/infrastructure/persistence/CloudflareAdapterContract';
import type { Env } from './env';
import { ApiError, errorResponse, json, requireOrigin } from './middleware/http';
import { bootstrapAdmin, createGuest, login, logout, restoreSession, saveSessionAppearance } from './routes/auth';
import { executeCommand, patchWorld, readProfile, readSnapshot, readWorld } from './routes/office';
import { startGame, playGame } from './routes/minigames';
import { upgradeRoom } from './routes/room';
import { changeEmployee, createEmployee, decodeEmployeeId, employeeDirectory, giftDirectory } from './routes/employees';

type Handler = (request: Request, env: Env, context: ExecutionContext) => Response | Promise<Response>;

const routes = new Map<string, Handler>([
  [`GET ${api.health}`, () => json({ ok: true })],
  [`POST ${api.guest}`, createGuest],
  [`POST ${api.login}`, login],
  [`POST ${api.logout}`, logout],
  [`GET ${api.session}`, restoreSession],
  [`PATCH ${api.sessionAppearance}`, saveSessionAppearance],
  [`POST ${api.bootstrapAdmin}`, bootstrapAdmin],
  [`GET ${api.loadProfile}`, readProfile],
  [`GET ${api.world}`, readWorld],
  [`GET ${api.snapshot}`, readSnapshot],
  [`PATCH ${api.world}`, patchWorld],
  [`POST ${api.submitCommand}`, executeCommand],
  [`POST ${api.startGame}`, startGame],
  [`POST ${api.playGame}`, playGame],
  [`GET ${api.employees}`, employeeDirectory],
  [`GET ${api.giftDirectory}`, giftDirectory],
  [`POST ${api.employees}`, createEmployee],
]);

export async function routeRequest(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname !== '/api' && !pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  try {
    const room = request.method === 'GET' && /^\/api\/rooms\/([^/]+)\/ws$/.exec(pathname);
    if (room) return await upgradeRoom(request, env, room[1]);
    const employee = /^\/api\/admin\/employees\/([^/]+)(\/reset-password)?$/.exec(pathname);
    if (employee && request.method === (employee[2] ? 'POST' : 'PATCH')) {
      requireOrigin(request);
      return await changeEmployee(request, env, context, decodeEmployeeId(employee[1]), Boolean(employee[2]));
    }
    const handler = routes.get(`${request.method} ${pathname}`);
    if (!handler) throw new ApiError(404, 'NOT_FOUND', 'The requested API route does not exist.');
    if (request.method !== 'GET') requireOrigin(request);
    return await handler(request, env, context);
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error);
    if (error instanceof ZodError)
      return errorResponse(new ApiError(400, 'INVALID_REQUEST', 'The request fields are invalid.'));
    console.error('Unhandled API error', request.method, pathname, error instanceof Error ? error.name : typeof error);
    return errorResponse(new ApiError(500, 'INTERNAL_ERROR', 'The office could not complete the request.'));
  }
}
