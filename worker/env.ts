import type { OfficeRoomDurableObject } from './realtime/OfficeRoomDurableObject';

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  OFFICE_ROOM: DurableObjectNamespace<OfficeRoomDurableObject>;
  OFFICE_BUSINESS_TIME_ZONE?: string;
  GIFT_CAMPAIGN_AUTOMATIC_DELIVERY?: string;
  CF_VERSION_METADATA?: WorkerVersionMetadata;
  FIRST_ADMIN_SECRET?: string;
  ROOM_VISIBILITY_RADIUS?: string;
  REALTIME_SFU_ENABLED?: string;
  REALTIME_SFU_APP_ID?: string;
  REALTIME_SFU_APP_SECRET?: string;
  REALTIME_SFU_DAILY_BYTES?: string;
  REALTIME_SFU_PILOT_ENABLED?: string;
  REALTIME_SFU_PILOT_ACTOR_IDS?: string;
  REALTIME_SFU_PILOT_EXPIRES_AT?: string;
  REALTIME_SFU_PILOT_MAX_HZ?: string;
  REALTIME_SFU_PILOT_ORIGIN?: string;
}
