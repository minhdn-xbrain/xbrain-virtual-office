import type { DeskLayout } from '../../kernel/types/customization';
import type { EconomyCommandEnvelope, EconomyCommandResult, OfficeWorldState, PlayerProfileState } from '../../kernel/ports/officeSave';
import type { EquippedPetNetworkSnapshot } from '../../kernel/types/inventory';
import type { GiftEventPayload } from '../../kernel/types/social';

/**
 * Cloudflare All-In-One Integration Contract (Documentation & Typed Wire Protocol).
 *
 * Target production stack:
 * 1. Cloudflare Pages: Hosts the built Vite SPA (`dist/`).
 * 2. Cloudflare Durable Objects (WebSocket Room Coordinator):
 *    - Ephemeral real-time state: player transform, yaw, chair occupancy, pet follow/rest position,
 *      proximity/A03 chat, live desk layout broadcast, gift burst events, community goal pulse.
 * 3. Cloudflare Workers + D1 (SQLite relational persistence):
 *    - Authoritative economy mutations validated with `idempotency_key` deduplication and
 *      server-side anti-cheat verification (`GameResultProof`).
 */

export const CLOUDFLARE_REST_ENDPOINTS = {
  loadProfile: 'GET /api/v2/players/:playerId/profile',
  loadWorldState: 'GET /api/v2/office/world',
  submitCommand: 'POST /api/v2/commands',
  roomWebsocket: 'GET /api/v2/rooms/:roomId/ws',
} as const;

export const CLOUDFLARE_D1_TABLES = {
  wallets: 'CREATE TABLE IF NOT EXISTS wallets (player_id TEXT PRIMARY KEY, balance INTEGER NOT NULL CHECK(balance >= 0), updated_at INTEGER NOT NULL);',
  transactions: 'CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE NOT NULL, player_id TEXT NOT NULL, type TEXT NOT NULL, amount INTEGER NOT NULL, source TEXT NOT NULL, label_vi TEXT NOT NULL, created_at INTEGER NOT NULL);',
  inventory: 'CREATE TABLE IF NOT EXISTS inventory (player_id TEXT NOT NULL, item_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity > 0), acquired_at INTEGER NOT NULL, PRIMARY KEY (player_id, item_id));',
  desk_layouts: 'CREATE TABLE IF NOT EXISTS desk_layouts (desk_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, owner_name TEXT NOT NULL, version INTEGER NOT NULL, slots_json TEXT NOT NULL, updated_at INTEGER NOT NULL);',
  pet_loadouts: 'CREATE TABLE IF NOT EXISTS pet_loadouts (player_id TEXT PRIMARY KEY, pet_id TEXT NOT NULL, accessory_id TEXT, nickname TEXT NOT NULL, updated_at INTEGER NOT NULL);',
  scores: 'CREATE TABLE IF NOT EXISTS scores (game_id TEXT NOT NULL, player_id TEXT NOT NULL, player_name TEXT NOT NULL, best_score INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (game_id, player_id));',
  quests: 'CREATE TABLE IF NOT EXISTS quests (player_id TEXT NOT NULL, date_key TEXT NOT NULL, quests_json TEXT NOT NULL, hidden_ids_json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (player_id, date_key));',
  gifts: 'CREATE TABLE IF NOT EXISTS gifts (id TEXT PRIMARY KEY, from_player_id TEXT NOT NULL, to_player_id TEXT NOT NULL, item_id TEXT NOT NULL, created_at INTEGER NOT NULL);',
} as const;

export type CloudflareWsServerEvent =
  | { type: 'DESK_LAYOUT_UPDATED'; deskLayout: DeskLayout }
  | { type: 'DESK_RELEASED'; deskId: string }
  | { type: 'PET_STATE_SYNC'; playerId: string; pet: EquippedPetNetworkSnapshot | null }
  | { type: 'GIFT_RECEIVED'; gift: GiftEventPayload }
  | { type: 'COMMUNITY_GOAL_UPDATED'; currentCount: number; targetCount: number };

export interface CloudflareWorkerCommandRequest {
  command: EconomyCommandEnvelope;
  authBearerToken?: string;
}

export interface CloudflareWorkerCommandResponse {
  result: EconomyCommandResult;
  serverTimestamp: number;
}

export interface CloudflareWorldBootstrapResponse {
  profile: PlayerProfileState;
  world: OfficeWorldState;
  serverTimestamp: number;
}
