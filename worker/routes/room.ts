import type { Env } from '../env';
import { ApiError, requireOrigin } from '../middleware/http';
import { resolveRoom } from '../realtime/roomRegistry';
import { TRUSTED_ROOM_IDENTITY } from '../realtime/roomValidation';
import { requireSession } from '../services/auth';
import { loadWorld } from '../database/officeRepository';

export async function upgradeRoom(request: Request, env: Env, roomId: string): Promise<Response> {
  const room = resolveRoom(roomId, env);
  if (!room) throw new ApiError(404, 'ROOM_NOT_FOUND', 'The requested room does not exist.');
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    throw new ApiError(426, 'UPGRADE_REQUIRED', 'A WebSocket upgrade is required.');
  }
  requireOrigin(request);
  const key = request.headers.get('Sec-WebSocket-Key') ?? '';
  if (request.headers.get('Sec-WebSocket-Version') !== '13' || !/^[A-Za-z0-9+/]{22}==$/.test(key)) {
    throw new ApiError(400, 'INVALID_WEBSOCKET_HANDSHAKE', 'The WebSocket handshake is invalid.');
  }
  const session = await requireSession(request, env.DB);
  if (
    session.user.accountType === 'guest' &&
    !(await loadWorld(env.DB, env.OFFICE_BUSINESS_TIME_ZONE)).world.guestAccessEnabled
  ) {
    throw new ApiError(403, 'GUEST_ACCESS_DISABLED', 'Guest access is currently disabled.');
  }
  const headers = new Headers(request.headers);
  headers.delete('Cookie');
  headers.delete('Authorization');
  headers.delete('x-partykit-props');
  headers.set('x-partykit-room', room.roomId);
  headers.set(TRUSTED_ROOM_IDENTITY, encodeURIComponent(JSON.stringify(session)));
  return room.stub.fetch(new Request(request.url, { headers }));
}
