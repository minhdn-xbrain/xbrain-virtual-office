import { MAX_MOVEMENT_HZ } from '../../src/infrastructure/cloudflare/network/roomProtocol';

export const DEFAULT_VISIBILITY_RADIUS = 14;
export const MIN_TRANSFORM_INTERVAL_MS = 1000 / MAX_MOVEMENT_HZ;
export const ROOM_IDLE_MS = 150_000;
export const ROOM_SWEEP_MS = 60_000;
export const JOIN_TIMEOUT_MS = 10_000;
export const MAX_ROOM_MESSAGE_RATE = 24;
export const MESSAGE_RATE_WINDOW_MS = 10_000;
export const CHAT_INTERVAL_MS = 750;
export const MAX_CONNECTIONS = 100;
