import { CHECKPOINT_HZ, CHECKPOINT_INTERVAL_MS, ROOM_HEARTBEAT_MS } from '../../shared/multiplayer/protocol/version';

export const WORLD_PATCH_INTERVAL_MS = CHECKPOINT_INTERVAL_MS;
// The checkpoint target is shared; the acceptance floor allows for network jitter.
export const MIN_TRANSFORM_INTERVAL_MS = WORLD_PATCH_INTERVAL_MS / 2;
export const ROOM_IDLE_MS = ROOM_HEARTBEAT_MS * 2 + 10_000;
export const ROOM_RESUME_MS = 150_000;
export const SESSION_RECHECK_MS = 30_000;
export const JOIN_TIMEOUT_MS = 10_000;
export const MAX_ROOM_MESSAGE_RATE = 160;
export const MESSAGE_RATE_WINDOW_MS = 10_000;
export const MAX_ROOM_MOVEMENTS_PER_WINDOW = CHECKPOINT_HZ * ((MESSAGE_RATE_WINDOW_MS + 1_000) / 1_000);
export const CHAT_INTERVAL_MS = 750;
export const MAX_CONNECTIONS = 60;
export const MOVEMENT_IDLE_MS = 850;
export const NPC_TICK_INTERVAL_MS = 200;
