import { ZodError } from 'zod';
import { CLOUDFLARE_REST_ENDPOINTS as api } from '../src/infrastructure/persistence/CloudflareAdapterContract';
import type { Env } from './env';
import { ApiError, errorResponse, json, requireOrigin } from './middleware/http';
import { bootstrapAdmin, createGuest, employeeDirectory, login, logout, restoreSession } from './routes/auth';
import { executeCommand, patchWorld, readProfile, readWorld } from './routes/office';
import { upgradeRoom } from './routes/room';

type Handler = (request: Request, env: Env, context: ExecutionContext) => Response | Promise<Response>;

const routes = new Map<string, Handler>([
  [`GET ${api.health}`, () => json({ ok: true })],
  [`POST ${api.guest}`, createGuest],
  [`POST ${api.login}`, login],
  [`POST ${api.logout}`, logout],
  [`GET ${api.session}`, restoreSession],
  [`POST ${api.bootstrapAdmin}`, bootstrapAdmin],
  [`GET ${api.loadProfile}`, readProfile],
  [`GET ${api.world}`, readWorld],
  [`PATCH ${api.world}`, patchWorld],
  [`POST ${api.submitCommand}`, executeCommand],
  [`GET ${api.employees}`, employeeDirectory],
]);

export async function routeRequest(request: Request, env: Env, context: ExecutionContext): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname !== '/api' && !pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
  try {
    const room = request.method === 'GET' && /^\/api\/rooms\/([^/]+)\/ws$/.exec(pathname);
    if (room) return await upgradeRoom(request, env, room[1]);
    const handler = routes.get(`${request.method} ${pathname}`);
    if (!handler) throw new ApiError(404, 'NOT_FOUND', 'The requested API route does not exist.');
    if (request.method !== 'GET') requireOrigin(request);
    return await handler(request, env, context);
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error);
    if (error instanceof ZodError) return errorResponse(new ApiError(400, 'INVALID_REQUEST', 'The request fields are invalid.'));
    console.error('Unhandled API error', request.method, pathname, error instanceof Error ? error.name : typeof error);
    return errorResponse(new ApiError(500, 'INTERNAL_ERROR', 'The office could not complete the request.'));
  }
}
