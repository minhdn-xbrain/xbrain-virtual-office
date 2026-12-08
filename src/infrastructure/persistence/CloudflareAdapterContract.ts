import type { EconomyCommandEnvelope, EconomyCommandResult } from '../../kernel/ports/officeSave';

export { PRIMARY_OFFICE_ROOM_ID, ROOM_PROTOCOL_VERSION } from '../../../shared/multiplayer/protocol/version';
export type { SupportedRoomId } from '../../../shared/multiplayer/protocol/version';
export type { RoomClientMessage, RoomServerMessage } from '../../../shared/multiplayer/protocol/messages';

export { CLOUDFLARE_REST_ENDPOINTS, employeePath, roomWebSocketPath } from '../../../shared/http/officeEndpoints';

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
