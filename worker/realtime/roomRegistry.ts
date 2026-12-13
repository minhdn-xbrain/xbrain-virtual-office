import { PRIMARY_OFFICE_ROOM_ID } from '../../shared/multiplayer/protocol/version';
import type { Env } from '../env';

export function resolveOffice(env: Pick<Env, 'OFFICE_ROOM'>) {
  return env.OFFICE_ROOM.getByName(PRIMARY_OFFICE_ROOM_ID);
}

/** The registry is the authority for externally supplied room names. */
export function resolveRoom(roomId: string, env: Env) {
  if (roomId !== PRIMARY_OFFICE_ROOM_ID) return null;
  return { roomId: PRIMARY_OFFICE_ROOM_ID, stub: resolveOffice(env) };
}
