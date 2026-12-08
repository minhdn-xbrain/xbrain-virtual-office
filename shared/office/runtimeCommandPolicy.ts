import type { EconomyCommandType } from '../../src/kernel/ports/officeSave';
import type { PermissionId, SessionUser } from '../../src/kernel/types/identity';
import { hasPermission } from '../../src/modules/identity/domain/permissionPolicy';

export type RuntimeCommandAccess = 'supported' | 'evidence-required' | 'internal-only' | 'unsupported';
export type OfficeRuntime = 'local' | 'cloudflare';
type Policy = { local: RuntimeCommandAccess; cloudflare: RuntimeCommandAccess; permissions: readonly PermissionId[] };

function policy(access: RuntimeCommandAccess, ...permissions: PermissionId[]): Policy {
  return { local: access, cloudflare: access, permissions };
}

export const runtimeCommandPolicies = {
  PURCHASE_ITEM: policy('supported', 'shop.purchase'),
  PURCHASE_CART: policy('supported', 'shop.purchase'),
  MANAGE_GIFT_CAMPAIGN: policy('supported', 'admin.gift.campaign'),
  LAUNCH_GIFT_CAMPAIGN: policy('supported', 'admin.gift.campaign'),
  SAVE_CATALOG_DRAFT: policy('supported', 'admin.catalog.manage'),
  PUBLISH_CATALOG_ITEM: policy('supported', 'admin.catalog.manage'),
  PUBLISH_SHOP_OFFER: policy('supported', 'admin.office.configure'),
  ADMIN_ASSET_ACTION: policy('supported', 'admin.employees.manage'),
  CLOSE_SHOP_OFFER: policy('supported', 'admin.office.configure'),
  SEND_OFFER_GIFT: policy('supported', 'shop.purchase', 'gift.send'),
  REDEEM_SHOP_OFFER: policy('supported', 'shop.purchase'),
  SET_WISHLIST_ITEM: policy('supported', 'shop.purchase'),
  SET_COLLECTION_SHOWCASE: policy('supported', 'inventory.manage'),
  CLAIM_COLLECTION_REWARD: policy('supported', 'inventory.manage', 'economy.earn'),
  CRAFT_ITEM: policy('supported', 'inventory.manage'),
  ENHANCE_ASSET: policy('supported', 'inventory.manage'),
  RECYCLE_ASSET: policy('supported', 'inventory.manage'),
  EQUIP_ITEM: policy('supported', 'inventory.manage'),
  SET_ITEM_PROTECTION: policy('supported', 'inventory.manage'),
  SET_INVENTORY_QUICKBAR: policy('supported', 'inventory.manage'),
  SET_INVENTORY_FAVORITE: policy('supported', 'inventory.manage'),
  SET_AVATAR_COSMETIC: policy('supported', 'inventory.manage'),
  MANAGE_AVATAR_LOADOUT: policy('supported', 'inventory.manage'),
  MANAGE_DESK_PRESET: policy('supported', 'desk.edit.own'),
  CLAIM_DESK: policy('supported', 'desk.claim'),
  RELEASE_DESK: policy('supported', 'desk.claim'),
  SET_DESK_SHOWCASE: policy('supported', 'desk.edit.own'),
  VOTE_DESK_SHOWCASE: policy('supported', 'world.interact.basic'),
  SAVE_DESK_LAYOUT: policy('supported', 'desk.edit.own'),
  EQUIP_PET: policy('supported', 'pet.manage'),
  CLAIM_QUEST: policy('supported', 'quest.claim', 'economy.earn'),
  CLAIM_ACHIEVEMENT: policy('supported', 'quest.claim', 'economy.earn'),
  EQUIP_BADGE: policy('supported', 'quest.claim'),
  SEND_GIFT: policy('supported', 'gift.send'),
  SEND_ASSET_GIFT: policy('supported', 'gift.send'),
  THANK_ASSET_GIFT: policy('supported', 'inventory.manage'),
  SETTLE_ASSET_GIFT: policy('supported', 'inventory.manage'),
  SET_ASSET_GIFT_PREFERENCE: policy('supported', 'inventory.manage'),
  SET_COMMERCE_POLICY: policy('supported', 'admin.economy.manage'),
  MODERATE_MARKET_LISTING: policy('supported', 'admin.market.moderate'),
  LIST_MARKET_ITEM: policy('supported', 'inventory.manage'),
  SETTLE_MARKET_ITEM: policy('supported', 'inventory.manage'),
  SET_SEASONAL_EVENT: policy('supported', 'admin.event.trigger'),
  COLLECT_HIDDEN_OBJECT: policy('evidence-required', 'quest.claim', 'economy.earn', 'world.interact.basic'),
  SUBMIT_GAME_SCORE: policy('evidence-required', 'minigame.play', 'economy.earn'),
  CLAIM_COMMUNITY_GOAL: policy('evidence-required', 'quest.claim', 'economy.earn'),
  RECORD_ACTIVITY_EVENT: policy('internal-only', 'economy.earn'),
  CLAIM_REWARD: policy('internal-only', 'economy.earn'),
} satisfies Record<EconomyCommandType, Policy>;

export function isOfficeCommand(value: string): value is EconomyCommandType {
  return Object.hasOwn(runtimeCommandPolicies, value);
}

export function canRunOfficeCommand(user: SessionUser | null, type: EconomyCommandType): boolean {
  return (
    user?.accountType === 'employee' &&
    runtimeCommandPolicies[type].permissions.every((permission) => hasPermission(user, permission))
  );
}
