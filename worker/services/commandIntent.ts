import { DESK_SHOWCASE_THEMES, MAX_SHOWCASE_TITLE } from '../../src/kernel/types/customization';
import { SHOWCASE_MAX_ASSETS } from '../../src/kernel/types/showcase';
import { AVATAR_COSMETIC_SLOTS, MAX_CUSTOMIZATION_NAME } from '../../src/kernel/types/customization';
import { z } from 'zod';
import {
  CATALOG_ID_PATTERN,
  type CatalogPublishRequest,
  isCatalogPublishRequest,
} from '../../src/kernel/types/catalogManagement';
import {
  SHOP_OFFER_SECTIONS,
  SHOP_OFFER_MAX_PRICE,
  SHOP_OFFER_MAX_STOCK,
  SHOP_OFFER_MAX_DURATION_MINUTES,
  SHOP_ROTATIONS,
  SHOP_OFFER_EVENTS,
} from '../../src/kernel/types/shopOffer';
import { MARKET_MAX_PRICE } from '../../src/kernel/types/marketplace';
import {
  ASSET_GIFT_MAX_LINES,
  ASSET_GIFT_MESSAGE_LIMIT,
  ASSET_GIFT_WRAPPINGS,
  ASSET_TRADE_MAX_COINS,
  GIFT_CAMPAIGN_ID,
  GIFT_CAMPAIGN_MAX_RECIPIENTS,
  GIFT_CAMPAIGN_MAX_QUANTITY,
  GIFT_RECOGNITION,
} from '../../src/kernel/types/assetGift';
import { canonicalFingerprint } from '../../shared/office/commandEvidence';
import { isOfficeCommand, runtimeCommandPolicies } from '../../shared/office/runtimeCommandPolicy';
import {
  MAX_INVENTORY_FAVORITES,
  MAX_SHOP_CART_LINES,
  MAX_SHOP_PURCHASE_QUANTITY,
} from '../../src/kernel/types/inventory';
import type { EconomyCommandType } from '../../src/kernel/ports/officeSave';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { ApiError } from '../middleware/http';

const catalogItemId = z.string().regex(CATALOG_ID_PATTERN);
const itemId = catalogItemId;
const deskId = z
  .string()
  .max(80)
  .refine((id) => OFFICE_MAP_DATA.desks.some((desk) => desk.id === id));
const achievementId = z.enum([
  'ach_newcomer',
  'ach_shopper',
  'ach_desk_master',
  'ach_pet_friend',
  'ach_arcade_pro',
  'ach_detective',
  'ach_generous',
  'ach_overtime_hero',
]);
const instance = z
  .strictObject({ assetId: z.string().min(1).max(180), expectedLevel: z.number().int().min(0).max(100) })
  .optional();
const expectedUnitPrice = z.number().int().min(0).max(SHOP_OFFER_MAX_PRICE).optional();
const slot = catalogItemId.nullable();
const assetId = z.string().min(1).max(180);
const item = z.object({ itemId });
const presetName = z.string().trim().min(1).max(MAX_CUSTOMIZATION_NAME);
const presetRequest = z.union([
  z.strictObject({ action: z.literal('save'), name: presetName }),
  z.strictObject({ action: z.literal('rename'), id: z.uuid(), name: presetName }),
  z.strictObject({ action: z.literal('delete'), id: z.uuid() }),
  z.strictObject({ action: z.literal('apply'), id: z.uuid() }),
]);
const assetAdminTarget = {
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[\w.-]{1,80}$/),
  reason: z.string().trim().min(3).max(240),
};
export const operationId = z.string().regex(/^[a-zA-Z0-9:._-]{1,128}$/);
export const gameSessionId = z.uuid();

const giftCampaignRequest = z.strictObject({
  campaignId: z.string().regex(GIFT_CAMPAIGN_ID),
  itemId,
  usernames: z
    .array(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[\w.-]{1,80}$/),
    )
    .min(1)
    .max(GIFT_CAMPAIGN_MAX_RECIPIENTS),
  quantity: z.number().int().min(1).max(GIFT_CAMPAIGN_MAX_QUANTITY),
  message: z.string().trim().max(ASSET_GIFT_MESSAGE_LIMIT),
  wrapping: z.enum(ASSET_GIFT_WRAPPINGS),
});
const schemas = {
  SAVE_CATALOG_DRAFT: z.strictObject({
    itemId: catalogItemId,
    definition: z.custom<CatalogPublishRequest>(isCatalogPublishRequest).nullable(),
  }),
  PUBLISH_CATALOG_ITEM: z.custom<CatalogPublishRequest>(isCatalogPublishRequest),
  PURCHASE_ITEM: item
    .extend({
      itemId: catalogItemId,
      expectedUnitPrice,
      quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY).optional(),
    })
    // Preserve the canonical legacy fingerprint for a one-item purchase.
    .transform(({ itemId, quantity, expectedUnitPrice }) => ({
      itemId,
      ...(quantity === undefined || quantity === 1 ? {} : { quantity }),
      ...(expectedUnitPrice === undefined ? {} : { expectedUnitPrice }),
    })),
  PURCHASE_CART: z.strictObject({
    lines: z
      .array(
        z.strictObject({
          itemId: catalogItemId,
          expectedUnitPrice,
          quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
        }),
      )
      .min(1)
      .max(MAX_SHOP_CART_LINES)
      .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length),
  }),
  ADMIN_ASSET_ACTION: z.discriminatedUnion('action', [
    z.strictObject({ ...assetAdminTarget, action: z.literal('inspect') }),
    z.strictObject({
      ...assetAdminTarget,
      action: z.literal('grant'),
      itemId,
      quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
    }),
    z.strictObject({ ...assetAdminTarget, action: z.literal('revoke'), assetId: z.string().min(1).max(180) }),
  ]),
  PUBLISH_SHOP_OFFER: z.strictObject({
    rotation: z.enum(SHOP_ROTATIONS).optional(),
    eventId: z.enum(SHOP_OFFER_EVENTS).nullable().optional(),
    edit: z.strictObject({ offerId: z.uuid(), revision: z.number().int().positive() }).optional(),
    bundleLines: z
      .array(
        z.strictObject({
          itemId: catalogItemId,
          quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
          unitPrice: z.number().int().min(0).max(SHOP_OFFER_MAX_PRICE),
        }),
      )
      .min(2)
      .max(8)
      .optional(),
    itemId: catalogItemId,
    section: z.enum(SHOP_OFFER_SECTIONS),
    unitPrice: z.number().int().min(0).max(SHOP_OFFER_MAX_PRICE),
    stockLimit: z.number().int().min(1).max(SHOP_OFFER_MAX_STOCK),
    perBuyerLimit: z.number().int().min(1).max(SHOP_OFFER_MAX_STOCK),
    startsInMinutes: z.number().int().min(0).max(SHOP_OFFER_MAX_DURATION_MINUTES),
    lastsMinutes: z.number().int().min(1).max(SHOP_OFFER_MAX_DURATION_MINUTES),
  }),
  CLOSE_SHOP_OFFER: z.strictObject({ offerId: z.uuid(), revision: z.number().int().positive() }),
  SEND_OFFER_GIFT: z.strictObject({
    offerId: z.uuid(),
    revision: z.number().int().positive(),
    quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
    recipientUsername: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[\w.-]{1,80}$/),
    wrapping: z.enum(ASSET_GIFT_WRAPPINGS),
    message: z.string().trim().max(ASSET_GIFT_MESSAGE_LIMIT),
    recognition: z.enum(GIFT_RECOGNITION).optional(),
  }),
  REDEEM_SHOP_OFFER: z.strictObject({
    offerId: z.uuid(),
    revision: z.number().int().positive(),
    quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
  }),
  LIST_MARKET_ITEM: z.strictObject({
    itemId,
    instance,
    quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
    price: z.number().int().min(1).max(MARKET_MAX_PRICE),
    partial: z.boolean().optional(),
  }),
  SET_COMMERCE_POLICY: z.strictObject({
    giftLifetimeDays: z.number().int().min(1).max(90).optional(),
    revision: z.number().int().min(0),
    marketFeePercent: z.number().int().min(0).max(15),
    gestureReward: z.number().int().min(0).max(10),
    rewardedGesturesPerDay: z.number().int().min(0).max(5),
  }),
  MODERATE_MARKET_LISTING: z.strictObject({ listingId: z.uuid(), reason: z.string().trim().min(3).max(240) }),
  SETTLE_MARKET_ITEM: z
    .strictObject({
      listingId: z.uuid(),
      decision: z.enum(['buy', 'cancel', 'reclaim-expired']),
      purchase: z
        .strictObject({
          quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
          revision: z.number().int().positive(),
        })
        .optional(),
    })
    .refine(({ decision, purchase }) => decision === 'buy' || purchase === undefined),
  LAUNCH_GIFT_CAMPAIGN: giftCampaignRequest,
  MANAGE_GIFT_CAMPAIGN: z.union([
    z.strictObject({ action: z.literal('schedule'), at: z.number().int().positive(), request: giftCampaignRequest }),
    z.strictObject({ action: z.enum(['cancel', 'deliver']), id: z.string().regex(GIFT_CAMPAIGN_ID) }),
  ]),
  THANK_ASSET_GIFT: z.strictObject({ giftId: z.uuid() }),
  SEND_ASSET_GIFT: z
    .strictObject({
      recognition: z.enum(GIFT_RECOGNITION).optional(),
      recipientId: z.string().min(1).max(180).optional(),
      recipientUsername: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[\w.-]{1,80}$/)
        .optional(),
      source: z.enum(['inventory', 'shop']),
      lines: z
        .array(
          z.strictObject({
            itemId: catalogItemId,
            instance,
            expectedUnitPrice,
            quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY),
          }),
        )
        .min(1)
        .max(ASSET_GIFT_MAX_LINES),
      message: z.string().trim().max(ASSET_GIFT_MESSAGE_LIMIT),
      wrapping: z.enum(ASSET_GIFT_WRAPPINGS),
      trade: z
        .strictObject({
          requested: z
            .array(
              z.strictObject({ itemId, instance, quantity: z.number().int().min(1).max(MAX_SHOP_PURCHASE_QUANTITY) }),
            )
            .min(1)
            .max(ASSET_GIFT_MAX_LINES),
          offerCoins: z.number().int().min(0).max(ASSET_TRADE_MAX_COINS),
          requestCoins: z.number().int().min(0).max(ASSET_TRADE_MAX_COINS),
        })
        .optional(),
    })
    .refine((request) => Boolean(request.recipientId) !== Boolean(request.recipientUsername)),
  SETTLE_ASSET_GIFT: z.strictObject({
    giftId: z.uuid(),
    decision: z.enum(['claim', 'decline', 'cancel', 'reclaim-expired']),
  }),
  SET_ASSET_GIFT_PREFERENCE: z.strictObject({ accepts: z.boolean() }),
  ENHANCE_ASSET: z.strictObject({
    assetId: z.string().min(1).max(180),
    expectedLevel: z.number().int().min(0).max(10),
  }),
  RECYCLE_ASSET: z.strictObject({
    assetId: z.string().min(1).max(180),
    expectedLevel: z.number().int().min(0).max(10),
  }),
  CRAFT_ITEM: z.strictObject({
    recipeId: z.string().regex(/^[a-z0-9-]{1,80}$/),
    revision: z.number().int().positive().optional(),
    instance,
  }),
  SET_COLLECTION_SHOWCASE: z.strictObject({
    assetIds: z.array(z.string().min(1).max(180)).max(SHOWCASE_MAX_ASSETS),
    badgeId: achievementId.nullable(),
    visible: z.boolean(),
  }),
  CLAIM_COLLECTION_REWARD: z.strictObject({ collectionId: z.string().regex(/^[a-z0-9-]{1,80}$/) }),
  SET_WISHLIST_ITEM: z.strictObject({ itemId: z.string().min(1).max(80), saved: z.boolean() }),
  EQUIP_ITEM: item,
  SET_ITEM_PROTECTION: z.strictObject({ itemId: z.string().min(1).max(80), protected: z.boolean() }),
  SET_INVENTORY_QUICKBAR: z.strictObject({ itemIds: z.array(catalogItemId).max(8) }),
  SET_INVENTORY_FAVORITE: z
    .strictObject({
      itemIds: z.array(catalogItemId).min(1).max(MAX_INVENTORY_FAVORITES),
      favorite: z.boolean(),
    })
    .transform(({ itemIds, favorite }) => ({ itemIds: [...new Set(itemIds)].sort(), favorite })),
  SET_AVATAR_COSMETIC: z.strictObject({ slot: z.enum(AVATAR_COSMETIC_SLOTS), itemId: slot }),
  MANAGE_AVATAR_LOADOUT: presetRequest,
  MANAGE_DESK_PRESET: presetRequest,
  CLAIM_DESK: z.object({ deskId }),
  RELEASE_DESK: z
    .object({ deskId: deskId.nullish() })
    .nullish()
    .transform((input) => (input?.deskId ? { deskId: input.deskId } : null)),
  SET_DESK_SHOWCASE: z.discriminatedUnion('visible', [
    z.strictObject({ visible: z.literal(false) }),
    z.strictObject({
      visible: z.literal(true),
      title: z.string().min(1).max(MAX_SHOWCASE_TITLE),
      theme: z.enum(DESK_SHOWCASE_THEMES),
    }),
  ]),
  VOTE_DESK_SHOWCASE: z.strictObject({ deskId }),
  SAVE_DESK_LAYOUT: z.object({
    deskId,
    expectedVersion: z.number().int().nonnegative().optional(),
    slotAssets: z
      .partialRecord(
        z.enum(['slot_01', 'slot_02', 'slot_03', 'slot_04', 'slot_05', 'slot_06', 'slot_07', 'slot_08']),
        assetId,
      )
      .optional(),
    slots: z.object({
      slot_01: slot,
      slot_02: slot,
      slot_03: slot,
      slot_04: slot,
      slot_05: slot,
      slot_06: slot,
      slot_07: slot,
      slot_08: slot,
    }),
  }),
  EQUIP_PET: z
    .object({
      petId: itemId,
      petAssetId: assetId.optional(),
      accessoryId: itemId.nullable(),
      accessoryAssetId: assetId.optional(),
      nickname: z.string().trim().max(18),
    })
    .nullable(),
  CLAIM_ACHIEVEMENT: z.object({ achievementId }),
  EQUIP_BADGE: z.object({ achievementId: achievementId.nullable() }),
  CLAIM_QUEST: z.object({
    questId: z.enum([
      'quest_morning_start',
      'quest_arcade_play',
      'quest_desk_decor',
      'quest_friendly_colleague',
      'quest_office_detective',
    ]),
    dateKey: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  }),
  SET_SEASONAL_EVENT: z.object({ eventId: z.enum(['normal', 'tet', 'christmas', 'birthday']) }),
  SEND_GIFT: z
    .object({ itemId, toPlayerId: z.string().max(80).optional(), recipientId: z.string().max(80).optional() })
    .transform(({ itemId, toPlayerId, recipientId }) => ({ itemId, toPlayerId: toPlayerId ?? recipientId ?? '' })),
  COLLECT_HIDDEN_OBJECT: z.strictObject({ hiddenId: z.string().regex(/^hidden-\d{4}-\d{2}-\d{2}-[1-5]$/) }),
  SUBMIT_GAME_SCORE: z.strictObject({ sessionId: gameSessionId }),
  CLAIM_COMMUNITY_GOAL: z.strictObject({
    weekKey: z
      .string()
      .regex(/^\d{4}-W\d{2}$/)
      .optional(),
  }),
  CLAIM_REWARD: null,
  RECORD_ACTIVITY_EVENT: null,
} satisfies Record<EconomyCommandType, z.ZodType | null>;

const envelope = z.object({
  expectedActorId: z.string().min(1).max(100).optional(),
  command: z.object({
    idempotencyKey: operationId,
    interactionId: operationId.optional(),
    type: z.string().max(40),
    payload: z.unknown().optional(),
  }),
});

type PublicType = Exclude<EconomyCommandType, 'RECORD_ACTIVITY_EVENT' | 'CLAIM_REWARD'>;
export type CommandIntent = {
  [K in PublicType]: { type: K; payload: z.output<(typeof schemas)[K]> } & {
    idempotencyKey: string;
    interactionId?: string;
  };
}[PublicType];

export function parseCommandIntent(body: unknown, actorId?: string): CommandIntent {
  const { command: input, expectedActorId } = envelope.parse(body);
  if (expectedActorId !== undefined && expectedActorId !== actorId) {
    throw new ApiError(409, 'SESSION_CHANGED', 'The session changed before the command could be processed.');
  }
  if (!isOfficeCommand(input.type)) throw new ApiError(400, 'UNKNOWN_COMMAND', 'The command is not recognized.');
  const schema = schemas[input.type];
  if (!schema || ['unsupported', 'internal-only'].includes(runtimeCommandPolicies[input.type].cloudflare)) {
    throw new ApiError(422, 'COMMAND_UNAVAILABLE', 'This command is unavailable to clients.');
  }
  // The same discriminator selects the payload schema and the resulting intent type.
  return { ...input, payload: schema.parse(input.payload) } as CommandIntent;
}

export function matchesLegacyFingerprint(intent: CommandIntent, stored: string): boolean {
  const [type, payload] = JSON.parse(stored);
  if (type !== intent.type) return false;
  const legacy = schemas[intent.type].safeParse(payload);
  return (
    legacy.success && canonicalFingerprint(type, legacy.data) === canonicalFingerprint(intent.type, intent.payload)
  );
}
