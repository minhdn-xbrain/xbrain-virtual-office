import type { ZoneId } from './game';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GraphicsPresetConfig {
  id: GraphicsQuality;
  labelVi: string;
  dpr: [number, number] | number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  particleDensity: number; // 0..1
  petAnimLod: 'minimal' | 'standard' | 'full';
  decorativeDetailRatio: number; // 0.4 | 0.75 | 1.0
  ambientAnimationLevel: number; // 0.2 | 0.65 | 1.0
  contactShadowsEnabled: boolean;
  microDetailsVisible: boolean;
}

export type CatalogCategory =
  | 'desk_decor'
  | 'pets'
  | 'pet_accessory'
  | 'avatar_style'
  | 'gift'
  | 'seasonal';

export type VoxelBaseModelId =
  | 'plant_cactus'
  | 'plant_bonsai'
  | 'plant_monstera'
  | 'lamp_modern'
  | 'lamp_retro'
  | 'figure_robot'
  | 'figure_cat'
  | 'mug_artisan'
  | 'book_stack'
  | 'photo_frame'
  | 'mini_speaker'
  | 'globe'
  | 'pet_corgi'
  | 'pet_cat'
  | 'pet_shiba'
  | 'pet_duck'
  | 'seasonal_lantern'
  | 'seasonal_tree'
  | 'seasonal_banner'
  | 'gift_box';

export type PetAccessoryStyle = 'bow' | 'sunglasses' | 'party_hat' | 'scarf' | 'bell';

export interface VoxelModelPalette {
  primary: string;
  secondary: string;
  accent: string;
}

export interface VoxelBoxSpecData {
  pos: [number, number, number];
  scale: [number, number, number];
  rotY?: number;
  color: string;
}

export interface CatalogItem {
  id: string;
  nameVi: string;
  descriptionVi: string;
  category: CatalogCategory;
  price: number;
  consumable: boolean;
  deskPlaceable?: boolean;
  baseModel: VoxelBaseModelId;
  scale: number;
  palette: VoxelModelPalette;
  /** Optional seasonal event tag */
  seasonalEventId?: SeasonalEventId;
  /** For avatar_style items: optional clothingColorId or accessory unlock */
  avatarStylePayload?: {
    clothingColorId?: string;
    clothingPrimary?: string;
    clothingAccent?: string;
    unlockHeadphones?: boolean;
    unlockGlasses?: boolean;
  };
  /** For pet_accessory items */
  petAccessoryStyle?: PetAccessoryStyle;
}

export interface InventoryEntry {
  itemId: string;
  quantity: number;
  acquiredAt: number;
}

export interface WalletTransaction {
  id: string;
  idempotencyKey: string;
  type: 'earn' | 'spend';
  amount: number;
  source:
    | 'initial_grant'
    | 'shop_purchase'
    | 'gomoku'
    | 'snake'
    | 'tetris'
    | 'memory'
    | 'daily_quest'
    | 'hidden_object'
    | 'achievement'
    | 'gift_bonus'
    | 'community_goal';
  labelVi: string;
  createdAt: number;
}

export type MiniGameId = 'gomoku' | 'snake' | 'tetris' | 'memory';

export interface GameResultProof {
  gameId: MiniGameId;
  score: number;
  durationMs: number;
  movesCount: number;
  outcome: 'win' | 'draw' | 'complete' | 'loss';
  clientTimestamp: number;
}

export interface DailyCapsState {
  dateKey: string; // YYYY-MM-DD
  gameCoinsEarned: number;
  lastRewardAtByGame: Partial<Record<MiniGameId, number>>;
}

export interface LeaderboardEntry {
  playerId: string;
  playerName: string;
  score: number;
  isNpc?: boolean;
  updatedAt: number;
}

export type DeskSlotId =
  | 'slot_01'
  | 'slot_02'
  | 'slot_03'
  | 'slot_04'
  | 'slot_05'
  | 'slot_06'
  | 'slot_07'
  | 'slot_08';

export interface DeskSlotDefinition {
  id: DeskSlotId;
  labelVi: string;
  /** Local offset relative to desk center (meters), Y is relative to desk top surface (0.75m) */
  localX: number;
  localY: number;
  localZ: number;
  /** Normalized 2D preview coordinates (0..100%) on the Desk Editor schematic */
  uiX: number;
  uiY: number;
}

export interface DeskLayout {
  deskId: string;
  ownerId: string;
  ownerName: string;
  version: number;
  slots: Record<DeskSlotId, string | null>;
  updatedAt: number;
}

export type PetBehaviorMode = 'follow' | 'rest';

export interface EquippedPetLoadout {
  petId: string;
  accessoryId: string | null;
  nickname: string;
}

export interface EquippedPetNetworkSnapshot {
  petId: string;
  accessoryId?: string | null;
  nickname?: string;
  behavior: PetBehaviorMode;
  position?: [number, number, number];
  yaw?: number;
}

export type DailyQuestId =
  | 'quest_morning_start'
  | 'quest_arcade_play'
  | 'quest_desk_decor'
  | 'quest_friendly_colleague'
  | 'quest_office_detective';

export interface DailyQuestDefinition {
  id: DailyQuestId;
  titleVi: string;
  descriptionVi: string;
  target: number;
  rewardOc: number;
}

export interface DailyQuestProgress {
  questId: DailyQuestId;
  progress: number;
  claimed: boolean;
}

export interface HiddenObjectSpawn {
  id: string;
  nameVi: string;
  zoneId: ZoneId;
  x: number;
  z: number;
  color: string;
  accentColor: string;
  rewardOc: number;
}

export type AchievementId =
  | 'ach_newcomer'
  | 'ach_shopper'
  | 'ach_desk_master'
  | 'ach_pet_friend'
  | 'ach_arcade_pro'
  | 'ach_detective'
  | 'ach_generous'
  | 'ach_overtime_hero';

export interface AchievementDefinition {
  id: AchievementId;
  titleVi: string;
  descriptionVi: string;
  badgeLabelVi: string;
  badgeColor: string;
  target: number;
  rewardOc: number;
}

export type SeasonalEventId = 'normal' | 'tet' | 'christmas' | 'birthday';

export interface SeasonalEventDefinition {
  id: SeasonalEventId;
  nameVi: string;
  descriptionVi: string;
  accentColor: string;
  bannerTextVi: string;
}

export interface GiftEventPayload {
  id: string;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  itemId: string;
  itemNameVi: string;
  createdAt: number;
}

export interface CommunityGoalState {
  weekKey: string;
  titleVi: string;
  currentCount: number;
  targetCount: number;
  bonusOc: number;
  claimedByPlayer: boolean;
}

export interface PlayerStatsCounters {
  gamesPlayed: number;
  gamesWon: number;
  itemsPurchased: number;
  decorPlacedCount: number;
  hiddenObjectsFound: number;
  giftsSent: number;
  wavesSent: number;
  overtimeMinutes: number;
}

export interface PlayerProfileState {
  version: number;
  playerId: string;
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
}

export interface OfficeAuditLogEntry {
  id: string;
  timestamp: number;
  actorId: string;
  action: string;
  detail: string;
}

export interface DeskOwnerRecord {
  ownerId: string;
  ownerName: string;
}

export interface OfficeWorldState {
  version: number;
  deskLayouts: Record<string, DeskLayout>;
  deskOwners: Record<string, DeskOwnerRecord>;
  leaderboards: Record<MiniGameId, LeaderboardEntry[]>;
  activeSeasonalEvent: SeasonalEventId;
  communityGoal: CommunityGoalState;
  guestAccessEnabled: boolean;
  announcementMessage: string;
  auditLogs: OfficeAuditLogEntry[];
}

export type EconomyCommandType =
  | 'PURCHASE_ITEM'
  | 'CLAIM_REWARD'
  | 'EQUIP_ITEM'
  | 'CLAIM_DESK'
  | 'RELEASE_DESK'
  | 'SAVE_DESK_LAYOUT'
  | 'EQUIP_PET'
  | 'COLLECT_HIDDEN_OBJECT'
  | 'CLAIM_QUEST'
  | 'CLAIM_ACHIEVEMENT'
  | 'EQUIP_BADGE'
  | 'SEND_GIFT'
  | 'SUBMIT_GAME_SCORE'
  | 'SET_SEASONAL_EVENT'
  | 'CLAIM_COMMUNITY_GOAL'
  | 'RECORD_ACTIVITY_EVENT';

export interface EconomyCommandEnvelope<T extends EconomyCommandType = EconomyCommandType, P = unknown> {
  idempotencyKey: string;
  playerId: string;
  clientTimestamp: number;
  type: T;
  payload: P;
}

export interface EconomyCommandResult {
  ok: boolean;
  deduplicated?: boolean;
  errorVi?: string;
  coinsDelta?: number;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  meta?: Record<string, unknown>;
}
