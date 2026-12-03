import type { OfficeRoomDurableObject } from './realtime/OfficeRoomDurableObject';

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  OFFICE_ROOM: DurableObjectNamespace<OfficeRoomDurableObject>;
  FIRST_ADMIN_SECRET?: string;
  ROOM_VISIBILITY_RADIUS?: string;
}
