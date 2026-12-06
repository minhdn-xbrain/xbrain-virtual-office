import { clientMessage, type RoomClientMessage } from '../../shared/multiplayer/protocol/messages';
import { ROOM_MESSAGE_BYTES, SFU_SIGNAL_BYTES } from '../../shared/multiplayer/protocol/version';
import type { RoomIdentity } from './roomTypes';

export const TRUSTED_ROOM_IDENTITY = 'X-XBrain-Room-Identity';

export function readRoomIdentity(request: Request): RoomIdentity | null {
  const header = request.headers.get(TRUSTED_ROOM_IDENTITY);
  if (!header) return null;
  try {
    // The namespace is internal. The Worker constructs this header after authentication.
    const identity: RoomIdentity = JSON.parse(decodeURIComponent(header));
    if (!identity.user?.id || !/^[a-f0-9]{64}$/.test(identity.tokenHash) || identity.expiresAt <= Date.now())
      return null;
    return identity;
  } catch {
    return null;
  }
}

export function parseClientMessage(raw: string | ArrayBuffer): RoomClientMessage | null {
  if (typeof raw !== 'string' || raw.length > SFU_SIGNAL_BYTES) return null;
  const bytes = new TextEncoder().encode(raw).byteLength;
  if (bytes > SFU_SIGNAL_BYTES) return null;
  try {
    const result = clientMessage.safeParse(JSON.parse(raw));
    return result.success && (bytes <= ROOM_MESSAGE_BYTES || result.data.type === 'SFU_REQUEST') ? result.data : null;
  } catch {
    return null;
  }
}
