import type { EconomyCommandEnvelope, EconomyCommandResult } from '../../kernel/ports/officeSave';

import { PRIMARY_OFFICE_ROOM_ID, type SupportedRoomId } from '../../../shared/multiplayer/protocol/version';

export { PRIMARY_OFFICE_ROOM_ID, ROOM_PROTOCOL_VERSION } from '../../../shared/multiplayer/protocol/version';
export type { SupportedRoomId } from '../../../shared/multiplayer/protocol/version';
export type { RoomClientMessage, RoomServerMessage } from '../../../shared/multiplayer/protocol/messages';

export const CLOUDFLARE_REST_ENDPOINTS = {
  health: '/api/health',
  guest: '/api/auth/guest',
  login: '/api/auth/login',
  logout: '/api/auth/logout',
  session: '/api/auth/session',
  sessionAppearance: '/api/auth/session/appearance',
  bootstrapAdmin: '/api/auth/bootstrap-admin',
  loadProfile: '/api/players/me/profile',
  world: '/api/office/world',
  snapshot: '/api/office/snapshot',
  submitCommand: '/api/commands',
  startGame: '/api/minigames/start',
  playGame: '/api/minigames/play',
  employees: '/api/admin/employees',
  giftDirectory: '/api/office/gift-directory',
  roomWebsocket: '/api/rooms/:roomId/ws',
} as const;

// GET /api/rooms/:roomId/ws is authorized by the Worker room registry.
// Currently only office is supported. Unsupported room IDs receive a JSON 404.
export function roomWebSocketPath(roomId: SupportedRoomId = PRIMARY_OFFICE_ROOM_ID): string {
  return CLOUDFLARE_REST_ENDPOINTS.roomWebsocket.replace(':roomId', roomId);
}

export function employeePath(id: string): string {
  return `${CLOUDFLARE_REST_ENDPOINTS.employees}/${encodeURIComponent(id)}`;
}

export interface CloudflareWorkerCommandRequest {
  command: EconomyCommandEnvelope;
}

export interface CloudflareWorkerCommandResponse {
  result: EconomyCommandResult;
  serverTimestamp: number;
}

export interface CloudflareApiError {
  error: { code: string; message: string };
}
