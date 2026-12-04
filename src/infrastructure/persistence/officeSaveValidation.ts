import { SCHEMA_VERSION, type OfficeAuditLogEntry, type OfficeWorldState, type PlayerProfileState } from '../../kernel/ports/officeSave';
import type { AchievementId, CommunityGoalState, DailyQuestId, DailyQuestProgress, LeaderboardEntry, MiniGameId, PlayerStatsCounters, SeasonalEventId } from '../../kernel/types/activity';
import type { DeskLayout } from '../../kernel/types/customization';
import type { DailyCapsState, WalletTransaction } from '../../kernel/types/economy';
import type { DeskOwnerRecord, EquippedPetLoadout, InventoryEntry } from '../../kernel/types/inventory';
import { isRecord } from './storageSchema';

type Check = (value: unknown) => boolean;
type Fields<T> = { [K in keyof T]-?: Check };

const isString = (value: unknown) => typeof value === 'string';
const isBoolean = (value: unknown) => typeof value === 'boolean';
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const isNullableString = (value: unknown) => value === null || isString(value);
const isCurrentSchema = (value: unknown) => value === SCHEMA_VERSION;

function hasFields<T>(value: unknown, fields: Fields<T>): value is T {
  if (!isRecord(value)) return false;
  return (Object.keys(fields) as Array<keyof T & string>).every((key) => fields[key](value[key]));
}

const listOf = (check: Check): Check => (value) => Array.isArray(value) && value.every(check);
const recordOf = (check: Check): Check => (value) => isRecord(value) && Object.values(value).every(check);
const oneOf = (values: readonly string[]): Check => (value) =>
  typeof value === 'string' && values.includes(value);

const isSeasonalEvent = oneOf(['normal', 'tet', 'christmas', 'birthday'] satisfies SeasonalEventId[]);
const isAchievement = oneOf([
  'ach_newcomer', 'ach_shopper', 'ach_desk_master', 'ach_pet_friend',
  'ach_arcade_pro', 'ach_detective', 'ach_generous', 'ach_overtime_hero',
] satisfies AchievementId[]);
const isMiniGame = oneOf(['gomoku', 'snake', 'tetris', 'memory'] satisfies MiniGameId[]);

const isTransaction = (value: unknown) => hasFields<WalletTransaction>(value, {
  id: isString,
  idempotencyKey: isString,
  type: oneOf(['earn', 'spend']),
  amount: isNumber,
  source: oneOf([
    'initial_grant', 'shop_purchase', 'gomoku', 'snake', 'tetris', 'memory',
    'daily_quest', 'hidden_object', 'achievement', 'gift_bonus', 'community_goal',
  ] satisfies WalletTransaction['source'][]),
  labelVi: isString,
  createdAt: isNumber,
});

const isInventoryEntry = (value: unknown) => hasFields<InventoryEntry>(value, {
  itemId: isString, quantity: isNumber, acquiredAt: isNumber,
});

const isPetLoadout = (value: unknown) => hasFields<EquippedPetLoadout>(value, {
  petId: isString, accessoryId: isNullableString, nickname: isString,
});

const isDailyCaps = (value: unknown) => hasFields<DailyCapsState>(value, {
  dateKey: isString,
  gameCoinsEarned: isNumber,
  lastRewardAtByGame: (rewards) => isRecord(rewards) &&
    Object.entries(rewards).every(([game, time]) => isMiniGame(game) && isNumber(time)),
});

function questProgress(questId: DailyQuestId): Check {
  return (value) => hasFields<DailyQuestProgress>(value, {
    questId: (id) => id === questId, progress: isNumber, claimed: isBoolean,
  });
}

const isQuestProgress = (value: unknown) => hasFields<PlayerProfileState['quests']>(value, {
  quest_morning_start: questProgress('quest_morning_start'),
  quest_arcade_play: questProgress('quest_arcade_play'),
  quest_desk_decor: questProgress('quest_desk_decor'),
  quest_friendly_colleague: questProgress('quest_friendly_colleague'),
  quest_office_detective: questProgress('quest_office_detective'),
});

const isStats = (value: unknown) => hasFields<PlayerStatsCounters>(value, {
  gamesPlayed: isNumber,
  gamesWon: isNumber,
  itemsPurchased: isNumber,
  decorPlacedCount: isNumber,
  hiddenObjectsFound: isNumber,
  giftsSent: isNumber,
  wavesSent: isNumber,
  overtimeMinutes: isNumber,
});

export function isPlayerProfile(value: unknown, playerId: string): value is PlayerProfileState {
  return hasFields<PlayerProfileState>(value, {
    schemaVersion: isCurrentSchema,
    playerId: (id) => id === playerId,
    walletBalance: isNumber,
    transactions: listOf(isTransaction),
    inventory: listOf(isInventoryEntry),
    equippedPet: (pet) => pet === null || isPetLoadout(pet),
    activeBadgeId: (id) => id === null || isAchievement(id),
    claimedDeskId: isNullableString,
    dailyCaps: isDailyCaps,
    questsDateKey: isString,
    quests: isQuestProgress,
    collectedHiddenIdsDateKey: isString,
    collectedHiddenIds: listOf(isString),
    unlockedAchievements: listOf(isAchievement),
    claimedAchievements: listOf(isAchievement),
    stats: isStats,
    processedIdempotencyKeys: listOf(isString),
    communityClaimWeek: (week) => week === undefined || isString(week),
  });
}

const isDeskSlots = (value: unknown) => hasFields<DeskLayout['slots']>(value, {
  slot_01: isNullableString, slot_02: isNullableString, slot_03: isNullableString, slot_04: isNullableString,
  slot_05: isNullableString, slot_06: isNullableString, slot_07: isNullableString, slot_08: isNullableString,
});

const isDeskLayout = (value: unknown) => hasFields<DeskLayout>(value, {
  deskId: isString, ownerId: isString, ownerName: isString, version: isNumber, slots: isDeskSlots, updatedAt: isNumber,
});

const isDeskOwner = (value: unknown) => hasFields<DeskOwnerRecord>(value, {
  ownerId: isString, ownerName: isString,
});

const isLeaderboard = listOf((value) => hasFields<LeaderboardEntry>(value, {
  playerId: isString,
  playerName: isString,
  score: isNumber,
  updatedAt: isNumber,
  isNpc: (npc) => npc === undefined || isBoolean(npc),
}));

const isCommunityGoal = (value: unknown) => hasFields<CommunityGoalState>(value, {
  weekKey: isString,
  titleVi: isString,
  currentCount: isNumber,
  targetCount: isNumber,
  bonusOc: isNumber,
  claimedByPlayer: isBoolean,
});

const isAuditLog = (value: unknown) => hasFields<OfficeAuditLogEntry>(value, {
  id: isString, timestamp: isNumber, actorId: isString, action: isString, detail: isString,
});

export function isOfficeWorld(value: unknown): value is OfficeWorldState {
  return hasFields<OfficeWorldState>(value, {
    schemaVersion: isCurrentSchema,
    deskLayouts: recordOf(isDeskLayout),
    deskOwners: recordOf(isDeskOwner),
    leaderboards: (boards) => hasFields<OfficeWorldState['leaderboards']>(boards, {
      gomoku: isLeaderboard, snake: isLeaderboard, tetris: isLeaderboard, memory: isLeaderboard,
    }),
    activeSeasonalEvent: isSeasonalEvent,
    communityGoal: isCommunityGoal,
    guestAccessEnabled: isBoolean,
    announcementMessage: isString,
    auditLogs: listOf(isAuditLog),
  });
}
