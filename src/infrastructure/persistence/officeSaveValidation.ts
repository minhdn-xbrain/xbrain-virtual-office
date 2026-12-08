import { DESK_SHOWCASE_THEMES, MAX_SHOWCASE_TITLE, MAX_SHOWCASE_VOTES } from '../../kernel/types/customization';
import { MAX_OFFICE_MOMENTS, OFFICE_MOMENT_KINDS } from '../../kernel/types/officeMoment';
import { isItemInstanceState } from '../../kernel/types/itemBehavior';
import {
  SCHEMA_VERSION,
  type OfficeAuditLogEntry,
  type OfficeWorldState,
  type PlayerProfileState,
} from '../../kernel/ports/officeSave';
import { LEADERBOARD_LIMIT } from '../../kernel/types/activity';
import { getIsoWeekKey, getLocalDateKey } from '../../kernel/types/dateKeys';
import type {
  AchievementId,
  CommunityGoalState,
  DailyQuestId,
  DailyQuestProgress,
  LeaderboardEntry,
  LeaderboardPeriods,
  GameLeaderboards,
  MiniGameId,
  PlayerStatsCounters,
  SeasonalEventId,
} from '../../kernel/types/activity';
import {
  AVATAR_COSMETIC_SLOTS,
  MAX_CUSTOMIZATION_NAME,
  MAX_CUSTOMIZATION_PRESETS,
  type AvatarLoadout,
  type DeskLayout,
  type DeskPreset,
} from '../../kernel/types/customization';
import type {
  CommerceEconomyPolicy,
  CommerceMetrics,
  DailyCapsState,
  WalletTransaction,
} from '../../kernel/types/economy';
import {
  MAX_INVENTORY_FAVORITES,
  MAX_PRIVATE_WISHLIST_ITEMS,
  MAX_RECENT_SHOP_ORDERS,
  MAX_SHOP_CART_LINES,
  MAX_SHOP_PURCHASE_QUANTITY,
  type DeskOwnerRecord,
  type EquippedPetLoadout,
  type InventoryEntry,
  type ShopOrder,
  type ShopOrderLine,
} from '../../kernel/types/inventory';
import {
  ASSET_GIFT_MAX_LINES,
  ASSET_GIFT_MESSAGE_LIMIT,
  ASSET_GIFT_STATUSES,
  ASSET_GIFT_WRAPPINGS,
  ASSET_TRADE_MAX_COINS,
  GIFT_CAMPAIGN_ID,
  GIFT_RECOGNITION,
  type AssetGift,
  type AssetGiftLine,
  type AssetGiftParty,
} from '../../kernel/types/assetGift';
import {
  ASSET_KINDS,
  ASSET_SOURCES,
  type AssetSelection,
  type InventoryAsset,
} from '../../kernel/types/inventoryAsset';
import {
  SHOP_OFFER_LIST_LIMIT,
  SHOP_OFFER_MAX_PRICE,
  SHOP_OFFER_MAX_STOCK,
  SHOP_OFFER_SECTIONS,
  SHOP_ROTATIONS,
  SHOP_OFFER_EVENTS,
  type ShopOffer,
} from '../../kernel/types/shopOffer';
import { MARKET_MAX_PRICE, MARKET_RESULT_LIMIT, type MarketListing } from '../../kernel/types/marketplace';
import {
  SHOWCASE_MAX_ASSETS,
  SHOWCASE_MAX_PROFILES,
  type ShowcasePreference,
  type ShowcaseCard,
} from '../../kernel/types/showcase';
import {
  CAMPAIGN_STATUSES,
  validCampaignRequest,
  type GiftCampaignSchedule,
  type GiftCampaignScheduleSummary,
} from '../../kernel/types/giftCampaignSchedule';
import {
  isCatalogPublishRequest,
  isCatalogRevisionHistory,
  MAX_CATALOG_DRAFTS,
} from '../../kernel/types/catalogManagement';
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

const listOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const recordOf =
  (check: Check): Check =>
  (value) =>
    isRecord(value) && Object.values(value).every(check);
const oneOf =
  (values: readonly string[]): Check =>
  (value) =>
    typeof value === 'string' && values.includes(value);

const isSeasonalEvent = oneOf(['normal', 'tet', 'christmas', 'birthday'] satisfies SeasonalEventId[]);
const isAchievement = oneOf([
  'ach_newcomer',
  'ach_shopper',
  'ach_desk_master',
  'ach_pet_friend',
  'ach_arcade_pro',
  'ach_detective',
  'ach_generous',
  'ach_overtime_hero',
] satisfies AchievementId[]);
const isMiniGame = oneOf(['gomoku', 'snake', 'tetris', 'memory'] satisfies MiniGameId[]);

const isTransaction = (value: unknown) =>
  hasFields<WalletTransaction>(value, {
    id: isString,
    idempotencyKey: isString,
    type: oneOf(['earn', 'spend']),
    amount: isNumber,
    marketFulfillment: (value) =>
      value === undefined ||
      hasFields(value, {
        listingId: isIdentifier,
        quantity: isQuantity,
        fee: isNonnegativeSafeInteger,
      }),
    source: oneOf([
      'initial_grant',
      'shop_purchase',
      'gomoku',
      'snake',
      'tetris',
      'memory',
      'daily_quest',
      'hidden_object',
      'achievement',
      'gift_bonus',
      'community_goal',
      'collection_reward',
      'shop_gift',
      'shop_gift_refund',
      'market_purchase',
      'market_sale',
      'trade_hold',
      'trade_settlement',
      'trade_refund',
      'asset_enhancement',
      'crafting_fee',
    ] satisfies WalletTransaction['source'][]),
    labelVi: isString,
    createdAt: isNumber,
  });

const isInventoryEntry = (value: unknown) =>
  hasFields<InventoryEntry>(value, {
    itemId: isString,
    quantity: isNumber,
    acquiredAt: isNumber,
  });

const isPetLoadout = (value: unknown) =>
  hasFields<EquippedPetLoadout>(value, {
    petId: isString,
    accessoryId: isNullableString,
    nickname: isString,
    petAssetId: (id) => id === undefined || isIdentifier(id),
    accessoryAssetId: (id) => id === undefined || isIdentifier(id),
  });

const isDailyCaps = (value: unknown) =>
  hasFields<DailyCapsState>(value, {
    dateKey: isString,
    gameCoinsEarned: isNumber,
    lastRewardAtByGame: (rewards) =>
      isRecord(rewards) && Object.entries(rewards).every(([game, time]) => isMiniGame(game) && isNumber(time)),
  });

function questProgress(questId: DailyQuestId): Check {
  return (value) =>
    hasFields<DailyQuestProgress>(value, {
      questId: (id) => id === questId,
      progress: isNumber,
      claimed: isBoolean,
    });
}

const isQuestProgress = (value: unknown) =>
  hasFields<PlayerProfileState['quests']>(value, {
    quest_morning_start: questProgress('quest_morning_start'),
    quest_arcade_play: questProgress('quest_arcade_play'),
    quest_desk_decor: questProgress('quest_desk_decor'),
    quest_friendly_colleague: questProgress('quest_friendly_colleague'),
    quest_office_detective: questProgress('quest_office_detective'),
  });

const isStats = (value: unknown) =>
  hasFields<PlayerStatsCounters>(value, {
    gamesPlayed: isNumber,
    gamesWon: isNumber,
    itemsPurchased: isNumber,
    decorPlacedCount: isNumber,
    hiddenObjectsFound: isNumber,
    giftsSent: isNumber,
    wavesSent: isNumber,
    overtimeMinutes: isNumber,
  });

const isNonnegativeSafeInteger = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function isShopOrder(value: unknown): value is ShopOrder {
  if (
    !hasFields<ShopOrder>(value, {
      id: isString,
      createdAt: isNonnegativeSafeInteger,
      total: isNonnegativeSafeInteger,
      lines: (lines) =>
        Array.isArray(lines) &&
        lines.length >= 1 &&
        lines.length <= MAX_SHOP_CART_LINES &&
        lines.every((line) =>
          hasFields<ShopOrderLine>(line, {
            itemId: isString,
            nameVi: isString,
            unitPrice: isNonnegativeSafeInteger,
            quantity: (qty) =>
              typeof qty === 'number' && Number.isSafeInteger(qty) && qty > 0 && qty <= MAX_SHOP_PURCHASE_QUANTITY,
          }),
        ),
    })
  )
    return false;
  return (
    new Set(value.lines.map((line) => line.itemId)).size === value.lines.length &&
    value.lines.reduce((total, line) => total + line.unitPrice * line.quantity, 0) === value.total
  );
}

const optionalUniqueIds = (ids: unknown) =>
  ids === undefined ||
  (Array.isArray(ids) &&
    ids.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 80) &&
    new Set(ids).size === ids.length);

const isQuantity = (value: unknown) =>
  isNonnegativeSafeInteger(value) && (value as number) >= 1 && (value as number) <= MAX_SHOP_PURCHASE_QUANTITY;
const isIdentifier = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 180;
const isParty = (value: unknown) => hasFields<AssetGiftParty>(value, { id: isIdentifier, displayName: isString });
const isAssetLevel = (level: unknown) => isNonnegativeSafeInteger(level) && (level as number) <= 100;
const isInstanceSelection = (value: unknown) =>
  hasFields<AssetSelection>(value, {
    assetId: isIdentifier,
    expectedLevel: isAssetLevel,
  });
const isGiftLine = (value: unknown) =>
  hasFields<AssetGiftLine>(value, {
    itemId: isIdentifier,
    nameVi: isString,
    quantity: isQuantity,
    unitPrice: isNonnegativeSafeInteger,
    heldAsset: (asset) => asset == null || isInventoryAsset(asset),
    purchasedAsset: (asset) => asset == null || isInventoryAsset(asset),
    instance: (choice) => choice == null || isInstanceSelection(choice),
  }) &&
  (!value.heldAsset ||
    (value.heldAsset.itemId === value.itemId &&
      value.heldAsset.kind === 'instance' &&
      value.quantity === 1 &&
      value.unitPrice === 0)) &&
  (!value.instance || (value.quantity === 1 && !value.heldAsset && !value.purchasedAsset)) &&
  (!value.purchasedAsset ||
    (!value.heldAsset &&
      value.quantity === 1 &&
      value.purchasedAsset.itemId === value.itemId &&
      value.purchasedAsset.kind === 'instance' &&
      value.purchasedAsset.source === 'shop'));
const areGiftLines = (value: unknown): value is AssetGiftLine[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= ASSET_GIFT_MAX_LINES &&
  value.every(isGiftLine) &&
  new Set(value.map((line) => line.itemId)).size === value.length;

export function isAssetGift(value: unknown): value is AssetGift {
  if (
    !hasFields<AssetGift>(value, {
      recognition: (kind) => kind == null || oneOf(GIFT_RECOGNITION)(kind),
      thankedAt: (at) => at == null || isNonnegativeSafeInteger(at),
      shopOffer: (ref) =>
        ref == null ||
        hasFields(ref, {
          id: isIdentifier,
          revision: (n) => isNonnegativeSafeInteger(n) && (n as number) > 0,
          units: isQuantity,
        }),
      campaignId: (id) => id == null || (typeof id === 'string' && GIFT_CAMPAIGN_ID.test(id)),
      id: isIdentifier,
      sender: isParty,
      recipient: isParty,
      source: oneOf(['inventory', 'shop']),
      lines: areGiftLines,
      message: (value) => typeof value === 'string' && value.length <= ASSET_GIFT_MESSAGE_LIMIT,
      wrapping: oneOf(ASSET_GIFT_WRAPPINGS),
      status: oneOf(ASSET_GIFT_STATUSES),
      createdAt: isNonnegativeSafeInteger,
      expiresAt: isNonnegativeSafeInteger,
      settledAt: (value) => value === null || isNonnegativeSafeInteger(value),
      totalPaid: isNonnegativeSafeInteger,
      trade: (terms) =>
        terms === undefined ||
        terms === null ||
        hasFields<NonNullable<AssetGift['trade']>>(terms, {
          requested: areGiftLines,
          offerCoins: (amount) => isNonnegativeSafeInteger(amount) && (amount as number) <= ASSET_TRADE_MAX_COINS,
          requestCoins: (amount) => isNonnegativeSafeInteger(amount) && (amount as number) <= ASSET_TRADE_MAX_COINS,
        }),
    })
  )
    return false;
  return (
    (value.thankedAt == null ||
      (value.status === 'claimed' && !value.trade && value.thankedAt >= (value.settledAt ?? 0))) &&
    (!value.shopOffer || (value.source === 'shop' && !value.trade && !value.campaignId)) &&
    value.lines.every((line) => !line.purchasedAsset || value.source === 'shop') &&
    value.sender.id !== value.recipient.id &&
    value.createdAt < value.expiresAt &&
    (value.status === 'pending') === (value.settledAt === null) &&
    (!value.trade || value.source === 'inventory') &&
    (value.source === 'shop' || value.totalPaid === 0) &&
    value.lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0) === value.totalPaid
  );
}

export function isInventoryAsset(value: unknown): value is InventoryAsset {
  return (
    hasFields<InventoryAsset>(value, {
      itemId: isIdentifier,
      assetId: isIdentifier,
      kind: oneOf(ASSET_KINDS),
      source: oneOf(ASSET_SOURCES),
      quantity: (qty) => isNonnegativeSafeInteger(qty) && (qty as number) > 0,
      acquiredAt: isNonnegativeSafeInteger,
      definitionVersion: isNonnegativeSafeInteger,
      enhancement: (level) => isNonnegativeSafeInteger(level) && (level as number) <= 100,
    }) &&
    (value.kind !== 'instance' || value.quantity === 1)
  );
}

export function isMarketListing(value: unknown): value is MarketListing {
  return (
    hasFields<MarketListing>(value, {
      partial: (terms) =>
        terms == null ||
        hasFields(terms, {
          originalQuantity: isQuantity,
          originalPrice: (price) => isNonnegativeSafeInteger(price) && (price as number) <= MARKET_MAX_PRICE,
          revision: (n) => isNonnegativeSafeInteger(n) && (n as number) > 0,
        }),
      heldAsset: (asset) => asset == null || isInventoryAsset(asset),
      enhancement: (level) => level == null || isAssetLevel(level),
      feePercent: (n) => n === undefined || (isNonnegativeSafeInteger(n) && (n as number) <= 15),
      id: isIdentifier,
      itemId: isIdentifier,
      sellerId: isIdentifier,
      sellerName: isString,
      itemName: isString,
      quantity: isQuantity,
      price: (amount) =>
        isNonnegativeSafeInteger(amount) && (amount as number) > 0 && (amount as number) <= MARKET_MAX_PRICE,
      status: oneOf(['open', 'sold', 'cancelled', 'expired']),
      createdAt: isNonnegativeSafeInteger,
      expiresAt: isNonnegativeSafeInteger,
      settledAt: (value) => value === null || isNonnegativeSafeInteger(value),
    }) &&
    value.expiresAt > value.createdAt &&
    (value.status === 'open') === (value.settledAt === null) &&
    (!value.heldAsset ||
      (value.heldAsset.kind === 'instance' && value.heldAsset.itemId === value.itemId && value.quantity === 1)) &&
    (!value.partial ||
      (!value.heldAsset &&
        value.partial.originalQuantity >= Math.max(2, value.quantity) &&
        value.partial.originalPrice >= value.price &&
        value.price >= value.quantity))
  );
}

export function isShopOffer(value: unknown): value is ShopOffer {
  return (
    hasFields<ShopOffer>(value, {
      rotation: (value) => value == null || oneOf(SHOP_ROTATIONS)(value),
      eventId: (value) => value == null || oneOf(SHOP_OFFER_EVENTS)(value),
      bundleLines: (lines) => lines == null || Array.isArray(lines),
      id: isIdentifier,
      itemId: isIdentifier,
      section: oneOf(SHOP_OFFER_SECTIONS),
      unitPrice: isNonnegativeSafeInteger,
      stockLimit: isNonnegativeSafeInteger,
      perBuyerLimit: isNonnegativeSafeInteger,
      sold: isNonnegativeSafeInteger,
      startsAt: isNonnegativeSafeInteger,
      endsAt: isNonnegativeSafeInteger,
      revision: isNonnegativeSafeInteger,
      active: isBoolean,
    }) &&
    value.unitPrice <= SHOP_OFFER_MAX_PRICE &&
    value.stockLimit >= 1 &&
    value.stockLimit <= SHOP_OFFER_MAX_STOCK &&
    value.perBuyerLimit >= 1 &&
    value.perBuyerLimit <= value.stockLimit &&
    value.sold <= value.stockLimit &&
    value.endsAt > value.startsAt &&
    value.revision > 0 &&
    (value.bundleLines == null ||
      (Array.isArray(value.bundleLines) &&
        value.bundleLines.length >= 2 &&
        value.bundleLines.length <= 8 &&
        value.bundleLines.every((line) =>
          hasFields(line, {
            itemId: isIdentifier,
            quantity: (qty) => typeof qty === 'number' && isNonnegativeSafeInteger(qty) && qty > 0 && qty <= 20,
            unitPrice: (price) =>
              typeof price === 'number' && isNonnegativeSafeInteger(price) && price <= SHOP_OFFER_MAX_PRICE,
          }),
        ) &&
        value.bundleLines[0].itemId === value.itemId &&
        new Set(value.bundleLines.map((line) => line.itemId)).size === value.bundleLines.length &&
        value.bundleLines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0) === value.unitPrice))
  );
}

const campaignSummaryFields: Fields<GiftCampaignScheduleSummary> = {
  id: (id) => typeof id === 'string' && GIFT_CAMPAIGN_ID.test(id),
  at: isNonnegativeSafeInteger,
  createdAt: isNonnegativeSafeInteger,
  recipientCount: isQuantity,
  status: oneOf(CAMPAIGN_STATUSES),
  completedAt: (at) => at === null || isNonnegativeSafeInteger(at),
  errorVi: isNullableString,
};
export function isGiftCampaignSchedule(value: unknown): value is GiftCampaignSchedule {
  return (
    hasFields<GiftCampaignSchedule>(value, {
      ...campaignSummaryFields,
      ownerId: isIdentifier,
      request: validCampaignRequest,
    }) &&
    value.id === value.request.campaignId &&
    value.recipientCount === value.request.usernames.length &&
    value.at > value.createdAt &&
    (value.status === 'scheduled') === (value.completedAt === null)
  );
}

const isPresetName = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= MAX_CUSTOMIZATION_NAME;
const isAvatarCosmetics = (value: unknown) =>
  isRecord(value) &&
  Object.entries(value).every(
    ([slot, id]) => AVATAR_COSMETIC_SLOTS.some((allowed) => allowed === slot) && isIdentifier(id),
  );

function isOptionalPresetList(value: unknown, validate: Check) {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.length <= MAX_CUSTOMIZATION_PRESETS &&
      value.every(validate) &&
      new Set(value.map((preset) => preset.id)).size === value.length)
  );
}

export function isPlayerProfile(value: unknown, playerId: string): value is PlayerProfileState {
  return hasFields<PlayerProfileState>(value, {
    catalogDrafts: (drafts) =>
      drafts === undefined ||
      (Array.isArray(drafts) && drafts.length <= MAX_CATALOG_DRAFTS && drafts.every(isCatalogPublishRequest)),
    campaignSchedules: (list) =>
      list === undefined ||
      (Array.isArray(list) && list.length <= 100 && list.every((entry) => hasFields(entry, campaignSummaryFields))),
    gestureRewardDay: (state) =>
      state === undefined ||
      hasFields(state, {
        dateKey: isString,
        recipientIds: (ids) =>
          Array.isArray(ids) && ids.length <= 5 && ids.every(isIdentifier) && new Set(ids).size === ids.length,
      }),
    showcase: (preference) =>
      preference === undefined ||
      hasFields<ShowcasePreference>(preference, {
        visible: isBoolean,
        badgeId: (badge) => badge === null || isAchievement(badge),
        assetIds: (ids) =>
          Array.isArray(ids) &&
          ids.length <= SHOWCASE_MAX_ASSETS &&
          ids.every(isIdentifier) &&
          new Set(ids).size === ids.length,
      }),
    schemaVersion: isCurrentSchema,
    playerId: (id) => id === playerId,
    walletBalance: isNumber,
    transactions: listOf(isTransaction),
    inventory: listOf(isInventoryEntry),
    inventoryAssets: (value) =>
      value === undefined ||
      (Array.isArray(value) &&
        value.every(isInventoryAsset) &&
        new Set(value.map((asset) => asset.assetId)).size === value.length),
    equippedPet: (pet) => pet === null || isPetLoadout(pet),
    avatarCosmetics: (cosmetics) => cosmetics === undefined || isAvatarCosmetics(cosmetics),
    avatarLoadouts: (list) =>
      isOptionalPresetList(list, (entry) =>
        hasFields<AvatarLoadout>(entry, {
          id: isIdentifier,
          name: isPresetName,
          cosmetics: isAvatarCosmetics,
        }),
      ),
    deskPresets: (list) =>
      isOptionalPresetList(list, (entry) =>
        hasFields<DeskPreset>(entry, {
          id: isIdentifier,
          name: isPresetName,
          slots: isDeskSlots,
        }),
      ),
    deskPlacementAssetIds: (slots) =>
      slots === undefined ||
      (isRecord(slots) && Object.entries(slots).every(([slot, id]) => /^slot_0[1-8]$/.test(slot) && isIdentifier(id))),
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
    recentShopOrders: (orders) =>
      orders === undefined ||
      (Array.isArray(orders) &&
        orders.length <= MAX_RECENT_SHOP_ORDERS &&
        orders.every(isShopOrder) &&
        new Set(orders.map((order) => order.id)).size === orders.length),
    discoveredCatalogItemIds: optionalUniqueIds,
    claimedCollectionIds: optionalUniqueIds,
    protectedCatalogItemIds: optionalUniqueIds,
    deskShowcaseSettings: (value) => value === undefined || hasFields(value, showcaseFields),
    deskShowcaseVotes: (value) =>
      value === undefined ||
      hasFields(value, {
        weekKey: isWeekKey,
        deskIds: (ids) => Array.isArray(ids) && ids.length <= MAX_SHOWCASE_VOTES && optionalUniqueIds(ids),
      }),
    quickbarItemIds: (ids) => optionalUniqueIds(ids) && (!Array.isArray(ids) || ids.length <= 8),
    favoriteCatalogItemIds: (ids) =>
      optionalUniqueIds(ids) && (!Array.isArray(ids) || ids.length <= MAX_INVENTORY_FAVORITES),
    acceptsAssetGifts: (value) => value === undefined || typeof value === 'boolean',
    assetGifts: (value) =>
      value === undefined ||
      (Array.isArray(value) &&
        value.length <= 100 &&
        value.every((gift) => isAssetGift(gift) && (gift.sender.id === playerId || gift.recipient.id === playerId))),
    shopOffers: (value) =>
      value === undefined ||
      (Array.isArray(value) && value.length <= SHOP_OFFER_LIST_LIMIT && value.every(isShopOffer)),
    marketListings: (value) =>
      value === undefined ||
      (Array.isArray(value) &&
        value.length <= MARKET_RESULT_LIMIT &&
        value.every((entry) => isMarketListing(entry) && (entry.status === 'open' || entry.sellerId === playerId))),
    wishlistItemIds: (ids) =>
      ids === undefined ||
      (Array.isArray(ids) &&
        ids.length <= MAX_PRIVATE_WISHLIST_ITEMS &&
        ids.every((id) => typeof id === 'string' && id.length > 0 && id.length <= 80) &&
        new Set(ids).size === ids.length),
  });
}

const isDeskSlots = (value: unknown) =>
  hasFields<DeskLayout['slots']>(value, {
    slot_01: isNullableString,
    slot_02: isNullableString,
    slot_03: isNullableString,
    slot_04: isNullableString,
    slot_05: isNullableString,
    slot_06: isNullableString,
    slot_07: isNullableString,
    slot_08: isNullableString,
  });

const isWeekKey = (value: unknown) => typeof value === 'string' && /^\d{4}-W\d{2}$/.test(value);
const showcaseFields = {
  title: (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= MAX_SHOWCASE_TITLE,
  theme: (value: unknown) => typeof value === 'string' && DESK_SHOWCASE_THEMES.some((theme) => theme === value),
};

const isDeskLayout = (value: unknown) =>
  hasFields<DeskLayout>(value, {
    showcase: (value) => value === undefined || hasFields(value, { ...showcaseFields, publishedAt: isNumber }),
    showcaseScore: (value) =>
      value === undefined ||
      hasFields(value, {
        weekKey: isWeekKey,
        weekly: isNonnegativeSafeInteger,
        total: isNonnegativeSafeInteger,
      }),
    slotInstances: (value) =>
      value === undefined ||
      (isRecord(value) &&
        Object.entries(value).every(([slot, instance]) => /^slot_0[1-8]$/.test(slot) && isItemInstanceState(instance))),
    slotDefinitionVersions: (value) =>
      value === undefined ||
      (isRecord(value) &&
        Object.entries(value).every(
          ([slot, version]) => /^slot_0[1-8]$/.test(slot) && isNonnegativeSafeInteger(version),
        )),
    slotEnhancements: (value) =>
      value === undefined ||
      (isRecord(value) &&
        Object.entries(value).every(
          ([slot, level]) => /^slot_0[1-8]$/.test(slot) && isNonnegativeSafeInteger(level) && (level as number) <= 10,
        )),
    deskId: isString,
    ownerId: isString,
    ownerName: isString,
    version: isNumber,
    slots: isDeskSlots,
    updatedAt: isNumber,
  });

const isDeskOwner = (value: unknown) =>
  hasFields<DeskOwnerRecord>(value, {
    ownerId: isString,
    ownerName: isString,
  });

const isLeaderboardEntry = (value: unknown): value is LeaderboardEntry =>
  hasFields<LeaderboardEntry>(value, {
    playerId: isString,
    playerName: isString,
    score: isNumber,
    updatedAt: isNumber,
    isNpc: (npc) => npc === undefined || isBoolean(npc),
  });

const areLeaderboards = (value: unknown, isBoard: Check) =>
  hasFields<GameLeaderboards>(value, { gomoku: isBoard, snake: isBoard, tetris: isBoard, memory: isBoard });

const isCanonicalInstant = (value: unknown): value is number =>
  typeof value === 'number' && isNonnegativeSafeInteger(value) && Number.isFinite(new Date(value).getTime());

function isCalendarDayKey(key: unknown): key is string {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const day = new Date(`${key}T00:00:00.000Z`);
  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === key;
}

function isValidIsoWeekKey(key: unknown): key is string {
  if (typeof key !== 'string') return false;
  const match = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/.exec(key);
  if (!match) return false;
  if (match[2] !== '53') return true;
  const year = match[1];
  const jan1 = new Date(`${year}-01-01T00:00:00.000Z`).getUTCDay();
  const leapYear = new Date(`${year}-02-29T00:00:00.000Z`).getUTCDate() === 29;
  return jan1 === 4 || (jan1 === 3 && leapYear);
}

function isPeriodBucket(value: unknown, window: 'today' | 'week', timeZone: string): boolean {
  if (!isRecord(value)) return false;
  const key = value.key;
  if (!(window === 'today' ? isCalendarDayKey(key) : isValidIsoWeekKey(key))) return false;
  const getKey = window === 'today' ? getLocalDateKey : getIsoWeekKey;
  return areLeaderboards(
    value.boards,
    (board) =>
      Array.isArray(board) &&
      board.length <= LEADERBOARD_LIMIT &&
      board.every(
        (entry) =>
          isLeaderboardEntry(entry) &&
          !entry.isNpc &&
          isCanonicalInstant(entry.updatedAt) &&
          getKey(entry.updatedAt, timeZone) === key,
      ),
  );
}

function isLeaderboardPeriods(value: unknown): value is LeaderboardPeriods {
  if (!isRecord(value) || !isCanonicalInstant(value.trackedFrom)) return false;
  const timeZone = value.timeZone;
  if (typeof timeZone !== 'string' || !timeZone.length || timeZone.length > 100) return false;
  try {
    // Validate the real zone even for an empty bucket; ICU aliases such as Asia/Ho_Chi_Minh remain valid.
    getLocalDateKey(value.trackedFrom, timeZone);
    return isPeriodBucket(value.today, 'today', timeZone) && isPeriodBucket(value.week, 'week', timeZone);
  } catch {
    return false;
  }
}

const isCommunityGoal = (value: unknown) =>
  hasFields<CommunityGoalState>(value, {
    weekKey: isString,
    titleVi: isString,
    currentCount: isNumber,
    targetCount: isNumber,
    bonusOc: isNumber,
    claimedByPlayer: isBoolean,
  });

const isAuditLog = (value: unknown) =>
  hasFields<OfficeAuditLogEntry>(value, {
    id: isString,
    timestamp: isNumber,
    actorId: isString,
    action: isString,
    detail: isString,
  });

export function isOfficeWorld(value: unknown): value is OfficeWorldState {
  return hasFields<OfficeWorldState>(value, {
    commerceMetrics: (metrics) =>
      metrics === undefined ||
      hasFields<CommerceMetrics>(metrics, {
        boundedHistory: isBoolean,
        orders: isNonnegativeSafeInteger,
        shopCoins: isNonnegativeSafeInteger,
        gifts: isNonnegativeSafeInteger,
        refunds: isNonnegativeSafeInteger,
        marketSales: isNonnegativeSafeInteger,
        marketFees: isNonnegativeSafeInteger,
      }),
    commercePolicy: (policy) =>
      policy === undefined ||
      hasFields<CommerceEconomyPolicy>(policy, {
        giftLifetimeDays: (n) =>
          n === undefined || (isNonnegativeSafeInteger(n) && (n as number) >= 1 && (n as number) <= 90),
        revision: isNonnegativeSafeInteger,
        marketFeePercent: (n) => isNonnegativeSafeInteger(n) && (n as number) <= 15,
        gestureReward: (n) => isNonnegativeSafeInteger(n) && (n as number) <= 10,
        rewardedGesturesPerDay: (n) => isNonnegativeSafeInteger(n) && (n as number) <= 5,
      }),
    publicShowcases: (cards) =>
      cards === undefined ||
      (Array.isArray(cards) &&
        cards.length <= SHOWCASE_MAX_PROFILES &&
        cards.every((card) =>
          hasFields<ShowcaseCard>(card, {
            playerId: isIdentifier,
            displayName: (name) => name === undefined || isString(name),
            badgeId: (badge) => badge === null || isAchievement(badge),
            items: (items) =>
              Array.isArray(items) &&
              items.length <= SHOWCASE_MAX_ASSETS &&
              items.every((item) => hasFields(item, { itemId: isIdentifier, enhancement: isAssetLevel })),
          }),
        )),
    catalogRevisions: (revisions) => revisions === undefined || isCatalogRevisionHistory(revisions),
    schemaVersion: isCurrentSchema,
    deskLayouts: recordOf(isDeskLayout),
    officeMoments: (value) =>
      value === undefined ||
      (Array.isArray(value) &&
        value.length <= MAX_OFFICE_MOMENTS &&
        value.every((moment) =>
          hasFields(moment, {
            id: isIdentifier,
            occurredAt: isNumber,
            kind: (kind) => OFFICE_MOMENT_KINDS.some((entry) => entry === kind),
          }),
        )),
    deskOwners: recordOf(isDeskOwner),
    leaderboards: (boards) => areLeaderboards(boards, listOf(isLeaderboardEntry)),
    leaderboardPeriods: (periods) => periods === undefined || isLeaderboardPeriods(periods),
    activeSeasonalEvent: isSeasonalEvent,
    communityGoal: isCommunityGoal,
    guestAccessEnabled: isBoolean,
    announcementMessage: isString,
    auditLogs: listOf(isAuditLog),
  });
}
