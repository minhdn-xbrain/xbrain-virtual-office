import { DEFAULT_COMMERCE_POLICY } from '../../src/kernel/types/economy';
import type { EconomyCommandEnvelope, OfficeWorldState, PlayerProfileState } from '../../src/kernel/ports/officeSave';
import type { ProfileDraft } from '../../src/kernel/contracts/OfficeTransaction';
import type { AssetGiftParty } from '../../src/kernel/types/assetGift';
import {
  MARKET_FEE_PERCENT,
  MARKET_LIFETIME_MS,
  MARKET_MAX_OPEN_PER_SELLER,
  MARKET_MAX_PRICE,
  MARKET_RESULT_LIMIT,
  quoteMarketQuantity,
  type MarketListRequest,
  type MarketSettlementRequest,
  type MarketListing,
} from '../../src/kernel/types/marketplace';
import { MAX_SHOP_PURCHASE_QUANTITY } from '../../src/kernel/types/inventory';
import { createInventoryPort } from '../../src/modules/inventory/services/inventoryPort';
import { createEconomyPort } from '../../src/modules/economy/services/walletPort';

export type MarketCommand =
  | { type: 'LIST_MARKET_ITEM'; payload: MarketListRequest }
  | { type: 'MODERATE_MARKET_LISTING'; payload: { listingId: string; reason: string } }
  | { type: 'SETTLE_MARKET_ITEM'; payload: MarketSettlementRequest };
export const isMarketCommand = (command: EconomyCommandEnvelope): command is EconomyCommandEnvelope & MarketCommand =>
  command.type === 'LIST_MARKET_ITEM' ||
  command.type === 'SETTLE_MARKET_ITEM' ||
  command.type === 'MODERATE_MARKET_LISTING';

export function projectMarket(listings: readonly MarketListing[], actorId: string): MarketListing[] {
  return listings
    .filter((listing) => listing.status === 'open' || listing.sellerId === actorId)
    .sort(
      (a, b) =>
        Number(b.status === 'open') - Number(a.status === 'open') ||
        Number(b.sellerId === actorId) - Number(a.sellerId === actorId) ||
        b.createdAt - a.createdAt ||
        b.id.localeCompare(a.id),
    )
    .slice(0, MARKET_RESULT_LIMIT)
    .map(({ heldAsset, ...listing }) => ({ ...listing, enhancement: heldAsset?.enhancement ?? listing.enhancement }));
}

export async function prepareMarketOperation(options: {
  actor: AssetGiftParty;
  profile: PlayerProfileState;
  command: EconomyCommandEnvelope & MarketCommand;
  now: number;
  world: OfficeWorldState;
  canBuy: boolean;
  openCount(id: string): Promise<number>;
  findListing(id: string): Promise<MarketListing | null>;
  loadProfile(id: string): Promise<PlayerProfileState>;
  isActiveSeller(id: string): Promise<boolean>;
}) {
  const { actor, profile, command, now, canBuy } = options;
  const fail = (errorVi: string) => ({ ok: false as const, errorVi });
  if (
    actor.id !== profile.playerId ||
    actor.id !== command.playerId ||
    !command.payload ||
    typeof command.payload !== 'object'
  ) {
    return fail('Phiên hoặc nội dung lệnh không hợp lệ.');
  }
  let beforeListing: MarketListing | null = null;
  let beforeSeller: PlayerProfileState | null = null;
  let listing: MarketListing;
  let coinsDelta = 0;
  let world = options.world;
  let moderationReason: string | null = null;
  let purchase: { quantity: number; price: number } | undefined;
  if (command.type !== 'LIST_MARKET_ITEM') {
    const { listingId } = command.payload;
    const decision = command.type === 'SETTLE_MARKET_ITEM' ? command.payload.decision : 'cancel';
    if (command.type === 'SETTLE_MARKET_ITEM' && decision !== 'buy' && command.payload.purchase !== undefined) {
      return fail('Thông tin mua không khớp với thao tác.');
    }
    if (typeof listingId !== 'string' || !/^[\w-]{1,80}$/.test(listingId)) return fail('Không tìm thấy tin đăng.');
    beforeListing = await options.findListing(listingId);
    if (!beforeListing || beforeListing.status !== 'open') return fail('Tin đăng không còn mở.');
    const expired = now >= beforeListing.expiresAt;
    if (command.type === 'MODERATE_MARKET_LISTING') {
      if (
        typeof command.payload.reason !== 'string' ||
        command.payload.reason.trim().length < 3 ||
        command.payload.reason.length > 240
      ) {
        return fail('Cần ghi lý do kiểm duyệt từ 3 đến 240 ký tự.');
      }
      moderationReason = command.payload.reason.trim();
      if (beforeListing.sellerId !== actor.id) {
        beforeSeller = await options.loadProfile(beforeListing.sellerId);
        if (beforeSeller.playerId !== beforeListing.sellerId) return fail('Không đọc được kho người bán.');
      }
    } else if (decision === 'buy') {
      if (
        !canBuy ||
        expired ||
        actor.id === beforeListing.sellerId ||
        !(await options.isActiveSeller(beforeListing.sellerId))
      ) {
        return fail('Không thể mua tin đăng này.');
      }
      const selection = command.type === 'SETTLE_MARKET_ITEM' ? command.payload.purchase : undefined;
      if (beforeListing.partial ? selection?.revision !== beforeListing.partial.revision : selection !== undefined) {
        return fail('Số lượng hoặc giá đã đổi. Hãy tải lại tin đăng.');
      }
      const quantity = selection?.quantity ?? beforeListing.quantity;
      const price = quoteMarketQuantity(beforeListing, quantity);
      if (price === null) return fail('Số lượng mua không hợp lệ.');
      if (profile.walletBalance < price) return fail('Không đủ Office Coins.');
      purchase = { quantity, price };
      beforeSeller = await options.loadProfile(beforeListing.sellerId);
      if (beforeSeller.playerId !== beforeListing.sellerId) return fail('Người bán không còn hợp lệ.');
    } else if (
      actor.id !== beforeListing.sellerId ||
      (decision === 'cancel' ? expired : decision === 'reclaim-expired' ? !expired : true)
    ) {
      return fail('Không thể hoàn lại vật phẩm này.');
    }
  }
  const original = new Map([[actor.id, profile]]);
  if (beforeSeller) original.set(beforeSeller.playerId, beforeSeller);
  const drafts = new Map(original);
  const draft: ProfileDraft = {
    read(id) {
      const value = drafts.get(id);
      if (!value) throw new Error('Profile is outside this listing settlement');
      return value;
    },
    write(id, next) {
      if (!original.has(id) || next.playerId !== id) throw new Error('Profile is outside this listing settlement');
      drafts.set(id, next);
    },
  };
  const inventory = createInventoryPort(draft, options.world.catalogRevisions, options.world);
  const economy = createEconomyPort(draft);

  if (command.type === 'LIST_MARKET_ITEM') {
    const { itemId, quantity, price, instance, partial } = command.payload;
    const item = inventory.getCatalogItem(actor.id, itemId);
    if (
      !item?.capabilities.trade ||
      (instance ? item.consumable || quantity !== 1 : !item.consumable) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_SHOP_PURCHASE_QUANTITY ||
      !Number.isSafeInteger(price) ||
      price < 1 ||
      price > MARKET_MAX_PRICE
    )
      return fail('Vật phẩm, số lượng hoặc giá không hợp lệ.');
    if (
      (partial !== undefined && typeof partial !== 'boolean') ||
      (partial && (instance || quantity < 2 || price < quantity))
    ) {
      return fail('Tin bán lẻ cần ít nhất hai vật phẩm tiêu hao và ít nhất 1 OC mỗi món.');
    }
    if ((await options.openCount(actor.id)) >= MARKET_MAX_OPEN_PER_SELLER) return fail('Bạn có quá nhiều tin đang mở.');
    const heldAsset = instance ? inventory.takeCommerceInstance(actor.id, itemId, instance) : null;
    if (instance && !heldAsset) return fail('Vật phẩm đang dùng, được bảo vệ hoặc không còn đúng cấp.');
    if (!instance) {
      const held = inventory.consumeItem(actor.id, itemId, quantity);
      if (!held.ok) return fail(held.errorVi ?? 'Không thể giữ vật phẩm.');
    }
    listing = {
      id: crypto.randomUUID(),
      sellerId: actor.id,
      sellerName: actor.displayName,
      itemId,
      itemName: item.nameVi,
      quantity,
      price,
      feePercent: (world.commercePolicy ?? DEFAULT_COMMERCE_POLICY).marketFeePercent,
      status: 'open',
      createdAt: now,
      ...(heldAsset ? { heldAsset } : {}),
      ...(partial ? { partial: { originalQuantity: quantity, originalPrice: price, revision: 1 } } : {}),
      expiresAt: now + MARKET_LIFETIME_MS,
      settledAt: null,
    };
  } else {
    const holding = beforeListing!;
    const refundOwner = moderationReason ? holding.sellerId : actor.id;
    const received = purchase?.quantity ?? holding.quantity;
    if (!Number.isSafeInteger(inventory.quantity(refundOwner, holding.itemId) + received))
      return fail('Kho đã đạt giới hạn.');
    const decision = command.type === 'MODERATE_MARKET_LISTING' ? 'cancel' : command.payload.decision;
    const status = purchase
      ? received < holding.quantity
        ? 'open'
        : 'sold'
      : decision === 'cancel'
        ? 'cancelled'
        : 'expired';
    if (purchase) {
      const grossBefore = holding.partial ? holding.partial.originalPrice - holding.price : 0;
      const feePercent = holding.feePercent ?? MARKET_FEE_PERCENT;
      const fee =
        Math.floor(((grossBefore + purchase.price) * feePercent) / 100) - Math.floor((grossBefore * feePercent) / 100);
      const payout = purchase.price - fee;
      if (!Number.isSafeInteger(economy.balance(holding.sellerId) + payout))
        return fail('Ví người bán đã đạt giới hạn.');
      const saleId = holding.partial ? `${holding.id}:${holding.partial.revision}` : holding.id;
      economy.debit(actor.id, {
        id: `market-buy:${saleId}`,
        idempotencyKey: command.idempotencyKey,
        source: 'market_purchase',
        amount: purchase.price,
        createdAt: now,
        type: 'spend',
        labelVi: `Mua ${received} × ${holding.itemName} ở chợ`,
        ...(holding.partial ? { marketFulfillment: { listingId: holding.id, quantity: received, fee } } : {}),
      });
      economy.credit(holding.sellerId, {
        id: `market-sale:${saleId}`,
        idempotencyKey: `market-sale:${saleId}`,
        source: 'market_sale',
        amount: payout,
        createdAt: now,
        type: 'earn',
        labelVi: `Bán ${received} × ${holding.itemName} ở chợ`,
      });
      coinsDelta = -purchase.price;
    }
    if (holding.heldAsset) inventory.restoreWorldItem(refundOwner, holding.heldAsset);
    else inventory.addItem(refundOwner, holding.itemId, now, received, purchase ? 'market' : 'refund');
    listing = {
      ...holding,
      status,
      settledAt: status === 'open' ? null : now,
      ...(holding.partial ? { partial: { ...holding.partial, revision: holding.partial.revision + 1 } } : {}),
      ...(purchase && status === 'open'
        ? { quantity: holding.quantity - received, price: holding.price - purchase.price }
        : {}),
    };
    if (moderationReason)
      world = {
        ...world,
        auditLogs: [
          ...world.auditLogs,
          {
            id: JSON.stringify(['market-moderation', actor.id, command.idempotencyKey]),
            timestamp: now,
            actorId: actor.id,
            action: command.type,
            detail: JSON.stringify({ listingId: holding.id, sellerId: holding.sellerId, reason: moderationReason }),
          },
        ].slice(-250),
      };
  }

  const sellerAfter = beforeSeller && drafts.get(beforeSeller.playerId)!;
  return {
    ok: true as const,
    beforeListing,
    listing,
    coinsDelta,
    world,
    profile: {
      ...draft.read(actor.id),
      marketListings: projectMarket(
        [...(profile.marketListings ?? []).filter((entry) => entry.id !== listing.id), listing],
        actor.id,
      ),
    },
    peerChange: beforeSeller && sellerAfter ? { before: beforeSeller, after: sellerAfter } : null,
  };
}
