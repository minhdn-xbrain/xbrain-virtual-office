import { CHECKPOINT_HZ } from '../../shared/multiplayer/protocol/version';

export const MIN_TRANSFORM_INTERVAL_MS = 750 / CHECKPOINT_HZ;
export const ROOM_IDLE_MS = 150_000;
export const ROOM_SWEEP_MS = 60_000;
export const JOIN_TIMEOUT_MS = 10_000;
export const MAX_ROOM_MESSAGE_RATE = 160;
export const MESSAGE_RATE_WINDOW_MS = 10_000;
export const CHAT_INTERVAL_MS = 750;
export const MAX_CONNECTIONS = 60;
export const WORLD_PATCH_INTERVAL_MS = 50;
export const MOVEMENT_IDLE_MS = 850;
export const NPC_TICK_INTERVAL_MS = 200;
