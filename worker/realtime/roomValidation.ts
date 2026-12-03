import { clientMessage, ROOM_MESSAGE_BYTES, type RoomClientMessage, type RoomTransform } from '../../src/infrastructure/cloudflare/network/roomProtocol';
import { findZoneAtPosition } from '../../src/world/engine/movement';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import type { RoomIdentity } from './roomTypes';

export const TRUSTED_ROOM_IDENTITY = 'X-XBrain-Room-Identity';

export function readRoomIdentity(request: Request): RoomIdentity | null {
  const header = request.headers.get(TRUSTED_ROOM_IDENTITY);
  if (!header) return null;
  try {
    // The namespace is internal. The Worker constructs this header after authentication.
    const identity: RoomIdentity = JSON.parse(decodeURIComponent(header));
    if (!identity.user?.id || !/^[a-f0-9]{64}$/.test(identity.tokenHash) || identity.expiresAt <= Date.now()) return null;
    return identity;
  } catch {
    return null;
  }
}

export function parseClientMessage(raw: string | ArrayBuffer): RoomClientMessage | null {
  if (typeof raw !== 'string' || raw.length > ROOM_MESSAGE_BYTES ||
    new TextEncoder().encode(raw).byteLength > ROOM_MESSAGE_BYTES) return null;
  try {
    const result = clientMessage.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function isValidTransform({ x, y, z, rotationY }: RoomTransform): boolean {
  return [x, y, z, rotationY].every(Number.isFinite) &&
    Math.abs(x) <= OFFICE_MAP_DATA.width / 2 && Math.abs(z) <= OFFICE_MAP_DATA.depth / 2 &&
    y >= -0.25 && y <= 3 && Math.abs(rotationY) <= Math.PI * 2;
}

export function zoneAt(x: number, z: number) {
  return findZoneAtPosition(x, z, OFFICE_MAP_DATA.zones)?.id ?? null;
}
