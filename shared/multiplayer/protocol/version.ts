export const ROOM_PROTOCOL_VERSION = 4;
export const PRIMARY_OFFICE_ROOM_ID = 'office' as const;
export type SupportedRoomId = typeof PRIMARY_OFFICE_ROOM_ID;

export const ROOM_HEARTBEAT_MS = 35_000;
export const ROOM_MESSAGE_BYTES = 4_096;
export const SFU_SIGNAL_BYTES = 16_384;
export const DEFAULT_VISIBILITY_RADIUS = 14;
export const CHECKPOINT_HZ = 40;
export const CHECKPOINT_INTERVAL_MS = 1_000 / CHECKPOINT_HZ;
export const PET_STATE_INTERVAL_MS = 200;
export const ROOM_TRAVEL_COOLDOWN_MS = 500;
export const SFU_CHANNEL = 'xbrain-movement';
export const SFU_DELIVERY = { ordered: false, maxRetransmits: 0 } as const;
