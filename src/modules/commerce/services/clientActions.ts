import type { PublishShopOffer } from '../../../kernel/types/shopOffer';
import type { MarketDecision, MarketListRequest, MarketSettlementRequest } from '../../../kernel/types/marketplace';
import type { OfficeCommandPayloads } from '../../../kernel/ports/officeSave';
import type { QuotedShopCartLine } from '../../../kernel/types/inventory';
import type { EmployeeId } from '../../../kernel/types/actor';
import type { EconomyCommandEnvelope } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';

export function createCommerceActions(resolveClient: () => OfficeClientPort) {
  async function submitMarket<K extends 'LIST_MARKET_ITEM' | 'SETTLE_MARKET_ITEM' | 'MODERATE_MARKET_LISTING'>(
    type: K,
    payload: OfficeCommandPayloads[K],
  ) {
    const client = resolveClient();
    const actorId = client.session()?.id;
    if (
      !actorId ||
      !client.identity.hasPermission(
        actorId,
        type === 'MODERATE_MARKET_LISTING' ? 'admin.market.moderate' : 'inventory.manage',
      )
    )
      return false;
    const command: EconomyCommandEnvelope<K> = {
      type,
      payload,
      playerId: actorId,
      clientTimestamp: client.clock.now(actorId),
      idempotencyKey: client.makeCommandKey('market', actorId),
    };
    const result = await client.submit(command, actorId);
    if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    if (result.ok && !result.deduplicated) client.notify(actorId, 'Đã xử lý giao dịch chợ.', 'success');
    return result.ok;
  }
  async function submitOffer<K extends 'PUBLISH_SHOP_OFFER' | 'CLOSE_SHOP_OFFER' | 'REDEEM_SHOP_OFFER'>(
    type: K,
    payload: OfficeCommandPayloads[K],
  ) {
    const client = resolveClient();
    const actorId = client.session()?.id;
    if (
      !actorId ||
      !client.identity.hasPermission(actorId, type === 'REDEEM_SHOP_OFFER' ? 'shop.purchase' : 'admin.office.configure')
    )
      return false;
    const result = await client.submit(
      {
        type,
        payload,
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        idempotencyKey: client.makeCommandKey('shop-offer', actorId),
      } satisfies EconomyCommandEnvelope<K>,
      actorId,
    );
    if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    if (result.ok && !result.deduplicated) client.notify(actorId, 'Đã xử lý ưu đãi.', 'success');
    return result.ok;
  }
  return {
    saveCommercePolicy: async (payload: OfficeCommandPayloads['SET_COMMERCE_POLICY']) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'admin.economy.manage')) return false;
      const result = await client.submit(
        {
          type: 'SET_COMMERCE_POLICY',
          playerId: actorId,
          payload,
          idempotencyKey: client.makeCommandKey('commerce-policy', actorId),
          clientTimestamp: client.clock.now(actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    sendOfferGift: async (payload: OfficeCommandPayloads['SEND_OFFER_GIFT']) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (
        !actorId ||
        !client.identity.hasPermission(actorId, 'shop.purchase') ||
        !client.identity.hasPermission(actorId, 'gift.send')
      )
        return false;
      const result = await client.submit(
        {
          type: 'SEND_OFFER_GIFT',
          playerId: actorId,
          payload,
          idempotencyKey: client.makeCommandKey('offer-gift', actorId),
          clientTimestamp: client.clock.now(actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      if (result.ok && !result.deduplicated)
        client.notify(actorId, 'Quà ưu đãi đã vào hộp thư riêng của đồng nghiệp.', 'success');
      return result.ok;
    },
    publishOffer: (request: PublishShopOffer) => submitOffer('PUBLISH_SHOP_OFFER', request),
    closeOffer: (offerId: string, revision: number) => submitOffer('CLOSE_SHOP_OFFER', { offerId, revision }),
    redeemOffer: (offerId: string, revision: number, quantity: number) =>
      submitOffer('REDEEM_SHOP_OFFER', { offerId, revision, quantity }),
    listMarketItem: (request: MarketListRequest) => submitMarket('LIST_MARKET_ITEM', request),
    moderateMarketItem: (listingId: string, reason: string) =>
      submitMarket('MODERATE_MARKET_LISTING', { listingId, reason }),
    settleMarketItem: (listingId: string, decision: MarketDecision, purchase?: MarketSettlementRequest['purchase']) =>
      submitMarket('SETTLE_MARKET_ITEM', { listingId, decision, ...(purchase ? { purchase } : {}) }),
    saveShowcase: async (payload: import('../../../kernel/types/showcase').ShowcasePreference) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'inventory.manage')) return false;
      const result = await client.submit(
        {
          type: 'SET_COLLECTION_SHOWCASE',
          playerId: actorId,
          payload,
          clientTimestamp: client.clock.now(actorId),
          idempotencyKey: client.makeCommandKey('showcase', actorId),
        },
        actorId,
      );
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
      return result.ok;
    },
    claimCollectionReward: async (collectionId: string) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (
        !actorId ||
        !client.identity.hasPermission(actorId, 'inventory.manage') ||
        !client.identity.hasPermission(actorId, 'economy.earn')
      )
        return;
      const command: EconomyCommandEnvelope<'CLAIM_COLLECTION_REWARD'> = {
        type: 'CLAIM_COLLECTION_REWARD',
        playerId: actorId,
        payload: { collectionId },
        idempotencyKey: client.makeCommandKey('collection', actorId),
        clientTimestamp: client.clock.now(actorId),
      };
      const result = await client.submit(command, actorId);
      if (result.ok && !result.deduplicated) client.notify(actorId, `Đã nhận ${result.coinsDelta ?? 0} OC.`, 'success');
      else if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    },
    purchaseCart: async (
      lines: QuotedShopCartLine[],
      operationKey: string,
      actorId: EmployeeId,
    ): Promise<'paid' | 'pending' | 'rejected'> => {
      const client = resolveClient();
      if (client.session()?.id !== actorId || !client.identity.hasPermission(actorId, 'shop.purchase'))
        return 'pending';
      const command: EconomyCommandEnvelope<'PURCHASE_CART'> = {
        type: 'PURCHASE_CART',
        idempotencyKey: operationKey,
        clientTimestamp: client.clock.now(actorId),
        playerId: actorId,
        payload: { lines },
      };
      const result = await client.submit(command, actorId);
      if (result.ok && !result.deduplicated) {
        client.play(actorId, 'playItemPickup');
        client.notify(actorId, 'Đã thanh toán giỏ hàng.', 'success');
      } else if (!result.ok && result.errorVi) {
        client.notify(actorId, result.errorVi, 'warning');
      }
      if (result.ok) return 'paid';
      // The Worker checks the matching durable receipt before these business
      // decisions. Session/auth or infrastructure errors cannot settle it.
      return result.errorCode === 'COMMAND_REJECTED' || result.errorCode === 'SHOP_PRICE_CHANGED'
        ? 'rejected'
        : 'pending';
    },
    setWishlistItem: async (itemId: string, saved: boolean) => {
      const client = resolveClient();
      const actorId = client.session()?.id;
      if (!actorId || !client.identity.hasPermission(actorId, 'shop.purchase')) return;
      const command: EconomyCommandEnvelope<'SET_WISHLIST_ITEM'> = {
        idempotencyKey: client.makeCommandKey('wishlist', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'SET_WISHLIST_ITEM',
        payload: { itemId, saved },
      };
      const result = await client.submit(command, actorId);
      if (!result.ok && result.errorVi) client.notify(actorId, result.errorVi, 'warning');
    },
    purchaseItem: async (itemId: string, requestedActorId?: EmployeeId, quantity = 1, expectedUnitPrice?: number) => {
      const client = resolveClient();
      const actorId = requestedActorId ?? client.session()?.id ?? client.profile().playerId;
      if (!client.identity.hasPermission(actorId, 'shop.purchase')) {
        const errorVi = client.permissionDeniedReason('shop.purchase');
        client.notify(actorId, errorVi, 'warning');
        return { ok: false, errorVi, profile: client.profile(actorId), world: client.world(actorId) };
      }
      const cmd: EconomyCommandEnvelope<'PURCHASE_ITEM'> = {
        idempotencyKey: client.makeCommandKey('buy', actorId),
        playerId: actorId,
        clientTimestamp: client.clock.now(actorId),
        type: 'PURCHASE_ITEM',
        payload: {
          itemId,
          ...(quantity === 1 ? {} : { quantity }),
          ...(expectedUnitPrice === undefined ? {} : { expectedUnitPrice }),
        },
      };
      const res = await client.submit(cmd, actorId);
      if (res.ok && !res.deduplicated) {
        client.play(actorId, 'playItemPickup');
        client.notify(
          actorId,
          `Đã mua ${quantity > 1 ? `${quantity} × ` : ''}${client.getItemName(actorId, itemId) ?? itemId}!`,
          'success',
        );
      } else if (res.errorVi) {
        client.notify(actorId, res.errorVi, 'warning');
      }
      return res;
    },
  };
}
