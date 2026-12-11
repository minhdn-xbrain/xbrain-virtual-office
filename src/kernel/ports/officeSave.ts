import type { AssetAdminRequest } from '../types/assetAdministration';
import type { PublishShopOffer, ShopOffer } from '../types/shopOffer';
import type { InventoryAsset } from '../types/inventoryAsset';
import type { MarketListing, MarketListRequest, MarketSettlementRequest } from '../types/marketplace';
import type { AssetGift, AssetGiftDecision, AssetGiftRequest } from '../types/assetGift';
import type {
  InventoryEntry,
  EquippedPetLoadout,
  DeskOwnerRecord,
  QuotedShopCartLine,
  ShopOrder,
} from '../types/inventory';
import type {
  AvatarCosmetics,
  AvatarCosmeticSlot,
  AvatarLoadout,
  AvatarLoadoutRequest,
  DeskLayout,
  DeskPreset,
  DeskPresetRequest,
  DeskSlotId,
} from '../types/customization';
import type {
  ActivityKind,
  GameResultProof,
  GameLeaderboards,
  LeaderboardPeriods,
  DailyQuestId,
  DailyQuestProgress,
  AchievementId,
  SeasonalEventId,
  CommunityGoalState,
  PlayerStatsCounters,
} from '../types/activity';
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
  catalogDrafts?: import('../types/catalogManagement').CatalogPublishRequest[];
  campaignSchedules?: import('../types/giftCampaignSchedule').GiftCampaignScheduleSummary[];
  /** Runtime setting projected for campaign administrators. */
  campaignAutomaticDelivery?: boolean;
  gestureRewardDay?: { dateKey: string; recipientIds: string[] };
  showcase?: import('../types/showcase').ShowcasePreference;
  schemaVersion: typeof SCHEMA_VERSION;
  playerId: EmployeeId;
  walletBalance: number;
  transactions: WalletTransaction[];
  /** Aggregate for compatibility with desk, pet, and shop views. */
  inventory: InventoryEntry[];
  inventoryAssets?: InventoryAsset[];
  equippedPet: EquippedPetLoadout | null;
  avatarCosmetics?: AvatarCosmetics;
  avatarLoadouts?: AvatarLoadout[];
  deskPresets?: DeskPreset[];
  deskShowcaseSettings?: import('../types/customization').DeskShowcaseSettings;
  deskShowcaseVotes?: import('../types/customization').DeskShowcaseVotes;
  deskPlacementAssetIds?: Partial<Record<DeskSlotId, string>>;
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
  /** Actor-private preference. Not part of world or realtime projections. */
  wishlistItemIds?: ItemId[];
  recentShopOrders?: ShopOrder[];
  discoveredCatalogItemIds?: ItemId[];
  claimedCollectionIds?: string[];
  protectedCatalogItemIds?: ItemId[];
  favoriteCatalogItemIds?: ItemId[];
  quickbarItemIds?: ItemId[];
  acceptsAssetGifts?: boolean;
  /** Read projection scoped to the current account; excluded from profile persistence. */
  assetGifts?: AssetGift[];
  marketListings?: MarketListing[];
  shopOffers?: ShopOffer[];
}

export interface OfficeWorldState {
  commerceMetrics?: import('../types/economy').CommerceMetrics;
  commercePolicy?: import('../types/economy').CommerceEconomyPolicy;
  publicShowcases?: import('../types/showcase').ShowcaseCard[];
  catalogRevisions?: import('../types/catalogManagement').CatalogRevision[];
  schemaVersion: typeof SCHEMA_VERSION;
  deskLayouts: Record<string, DeskLayout>;
  officeMoments?: import('../types/officeMoment').OfficeMoment[];
  deskOwners: Record<string, DeskOwnerRecord>;
  leaderboards: GameLeaderboards;
  leaderboardPeriods?: LeaderboardPeriods;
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
  PURCHASE_ITEM: { itemId: ItemId; quantity?: number; expectedUnitPrice?: number };
  PURCHASE_CART: { lines: QuotedShopCartLine[] };
  PUBLISH_SHOP_OFFER: PublishShopOffer;
  SET_COMMERCE_POLICY: import('../types/economy').CommerceEconomyPolicy;
  SAVE_CATALOG_DRAFT: import('../types/catalogManagement').CatalogDraftRequest;
  PUBLISH_CATALOG_ITEM: import('../types/catalogManagement').CatalogPublishRequest;
  ADMIN_ASSET_ACTION: AssetAdminRequest;
  CLOSE_SHOP_OFFER: { offerId: string; revision: number };
  REDEEM_SHOP_OFFER: { offerId: string; revision: number; quantity: number };
  SEND_OFFER_GIFT: {
    offerId: string;
    revision: number;
    quantity: number;
    recipientUsername: string;
    message: string;
    wrapping: import('../types/assetGift').AssetGiftWrapping;
    recognition?: import('../types/assetGift').GiftRecognition;
  };
  SET_WISHLIST_ITEM: { itemId: ItemId; saved: boolean };
  SET_COLLECTION_SHOWCASE: import('../types/showcase').ShowcasePreference;
  CLAIM_COLLECTION_REWARD: { collectionId: string };
  CRAFT_ITEM: { recipeId: string; revision?: number; instance?: import('../types/inventoryAsset').AssetSelection };
  ENHANCE_ASSET: { assetId: string; expectedLevel: number };
  RECYCLE_ASSET: { assetId: string; expectedLevel: number };
  SEND_ASSET_GIFT: AssetGiftRequest;
  MANAGE_GIFT_CAMPAIGN: import('../types/giftCampaignSchedule').ManageGiftCampaign;
  LAUNCH_GIFT_CAMPAIGN: import('../types/assetGift').GiftCampaignRequest;
  SETTLE_ASSET_GIFT: { giftId: string; decision: AssetGiftDecision };
  THANK_ASSET_GIFT: { giftId: string };
  SET_ASSET_GIFT_PREFERENCE: { accepts: boolean };
  LIST_MARKET_ITEM: MarketListRequest;
  MODERATE_MARKET_LISTING: { listingId: string; reason: string };
  SETTLE_MARKET_ITEM: MarketSettlementRequest;
  CLAIM_REWARD: { amount: number; source: WalletTransaction['source']; labelVi: string };
  EQUIP_ITEM: { itemId: ItemId };
  SET_ITEM_PROTECTION: { itemId: ItemId; protected: boolean };
  SET_INVENTORY_QUICKBAR: { itemIds: ItemId[] };
  SET_INVENTORY_FAVORITE: { itemIds: ItemId[]; favorite: boolean };
  SET_AVATAR_COSMETIC: { slot: AvatarCosmeticSlot; itemId: ItemId | null };
  MANAGE_AVATAR_LOADOUT: AvatarLoadoutRequest;
  MANAGE_DESK_PRESET: DeskPresetRequest;
  CLAIM_DESK: { deskId: DeskId; playerName: string };
  RELEASE_DESK: { deskId?: DeskId | null } | null | undefined;
  SET_DESK_SHOWCASE: { visible: false } | ({ visible: true } & import('../types/customization').DeskShowcaseSettings);
  VOTE_DESK_SHOWCASE: { deskId: DeskId };
  SAVE_DESK_LAYOUT: {
    deskId: DeskId;
    slots: Record<DeskSlotId, ItemId | null>;
    slotAssets?: Partial<Record<DeskSlotId, string>>;
    expectedVersion?: number;
  };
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

export interface EconomyCommandEnvelope<
  T extends EconomyCommandType = EconomyCommandType,
  P extends OfficeCommandPayloads[T] = OfficeCommandPayloads[T],
> {
  idempotencyKey: string;
  playerId: EmployeeId;
  clientTimestamp: number;
  interactionId?: string;
  type: T;
  payload: P;
}

export type OfficeCommandRequest =
  | EconomyCommandEnvelope
  | (Omit<EconomyCommandEnvelope, 'type' | 'payload'> &
      (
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
