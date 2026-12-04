import type { InventoryEntry, EquippedPetLoadout, DeskOwnerRecord } from '../types/inventory';
import type { DeskLayout, DeskSlotId } from '../types/customization';
import type { ActivityKind, GameResultProof, MiniGameId, LeaderboardEntry, DailyQuestId, DailyQuestProgress, AchievementId, SeasonalEventId, CommunityGoalState, PlayerStatsCounters } from '../types/activity';
import type { DailyCapsState, WalletTransaction } from '../types/economy';
import type { DeskId, EmployeeId, ItemId } from '../types/actor';

export const SCHEMA_VERSION = 1;

export interface OfficeAuditLogEntry {
  id: string;
  timestamp: number;
  actorId: string;
  action: string;
  detail: string;
}

export interface PlayerProfileState {
  schemaVersion: typeof SCHEMA_VERSION;
  playerId: EmployeeId;
  walletBalance: number;
  transactions: WalletTransaction[];
  inventory: InventoryEntry[];
  equippedPet: EquippedPetLoadout | null;
  activeBadgeId: AchievementId | null;
  claimedDeskId: string | null;
  dailyCaps: DailyCapsState;
  questsDateKey: string;
  quests: Record<DailyQuestId, DailyQuestProgress>;
  collectedHiddenIdsDateKey: string;
  collectedHiddenIds: string[];
  unlockedAchievements: AchievementId[];
  claimedAchievements: AchievementId[];
  stats: PlayerStatsCounters;
  processedIdempotencyKeys: string[];
  communityClaimWeek?: string;
}

export interface OfficeWorldState {
  schemaVersion: typeof SCHEMA_VERSION;
  deskLayouts: Record<string, DeskLayout>;
  deskOwners: Record<string, DeskOwnerRecord>;
  leaderboards: Record<MiniGameId, LeaderboardEntry[]>;
  activeSeasonalEvent: SeasonalEventId;
  communityGoal: CommunityGoalState;
  guestAccessEnabled: boolean;
  announcementMessage: string;
  auditLogs: OfficeAuditLogEntry[];
}

export interface OfficeWorldPatch {
  guestAccessEnabled?: boolean;
  announcementMessage?: string;
  auditEntry: OfficeAuditLogEntry;
}

export interface OfficeCommandPayloads {
  PURCHASE_ITEM: { itemId: ItemId };
  CLAIM_REWARD: { amount: number; source: WalletTransaction['source']; labelVi: string };
  EQUIP_ITEM: { itemId: ItemId };
  CLAIM_DESK: { deskId: DeskId; playerName: string };
  RELEASE_DESK: { deskId?: DeskId | null } | null | undefined;
  SAVE_DESK_LAYOUT: { deskId: DeskId; slots: Record<DeskSlotId, ItemId | null> };
  EQUIP_PET: EquippedPetLoadout | null;
  COLLECT_HIDDEN_OBJECT: { hiddenId: string };
  CLAIM_QUEST: { questId: DailyQuestId; dateKey?: string };
  CLAIM_ACHIEVEMENT: { achievementId: AchievementId };
  EQUIP_BADGE: { achievementId: AchievementId | null };
  SEND_GIFT:
    | { itemId: ItemId; toPlayerId: EmployeeId; toPlayerName: string }
    | { itemId: ItemId; recipientId: EmployeeId; recipientName: string; senderName: string };
  SUBMIT_GAME_SCORE: { proof: GameResultProof; playerName: string; cooldownMs?: number };
  SET_SEASONAL_EVENT: { eventId: SeasonalEventId; audit?: true };
  CLAIM_COMMUNITY_GOAL: Record<string, never>;
  RECORD_ACTIVITY_EVENT: { kind: ActivityKind };
}

export type EconomyCommandType = keyof OfficeCommandPayloads;

export interface EconomyCommandEnvelope<T extends EconomyCommandType = EconomyCommandType, P extends OfficeCommandPayloads[T] = OfficeCommandPayloads[T]> {
  idempotencyKey: string;
  playerId: EmployeeId;
  clientTimestamp: number;
  interactionId?: string;
  type: T;
  payload: P;
}

export type OfficeCommandRequest = EconomyCommandEnvelope | (Omit<EconomyCommandEnvelope, 'type' | 'payload'> & (
  | { type: 'SUBMIT_GAME_SCORE'; payload: { sessionId: string } }
  | { type: 'CLAIM_COMMUNITY_GOAL'; payload: { weekKey: string } }
));

export interface OfficeSnapshot {
  profile: PlayerProfileState;
  world: OfficeWorldState;
  revision?: number;
  serverTimestamp?: number;
  timeZone?: string;
}

export interface EconomyCommandResult {
  ok: boolean;
  deduplicated?: boolean;
  errorCode?: string;
  revision?: number;
  commandId?: string;
  serverTimestamp?: number;
  timeZone?: string;
  errorVi?: string;
  coinsDelta?: number;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  meta?: Record<string, unknown>;
}
