import type { AssetGift, AssetGiftLine, AssetGiftParty } from '../../src/kernel/types/assetGift';
import {
  giftLifetimeMs,
  ASSET_GIFT_MAX_PENDING_PER_SENDER,
  ASSET_GIFT_MESSAGE_LIMIT,
  ASSET_GIFT_WRAPPINGS,
  GIFT_RECOGNITION,
} from '../../src/kernel/types/assetGift';
import { projectGiftBox } from './assetGiftOperation';
import type {
  EconomyCommandEnvelope,
  OfficeCommandPayloads,
  OfficeWorldState,
  PlayerProfileState,
} from '../../src/kernel/ports/officeSave';
import {
  SHOP_OFFER_SECTIONS,
  SHOP_OFFER_LIST_LIMIT,
  SHOP_ROTATIONS,
  SHOP_OFFER_EVENTS,
  shopOfferIsOpen,
  SHOP_OFFER_MAX_DURATION_MINUTES,
  SHOP_OFFER_MAX_PRICE,
  SHOP_OFFER_MAX_STOCK,
  SHOP_OFFER_MAX_BUNDLE_LINES,
  shopBundlePrice,
  type ShopOffer,
} from '../../src/kernel/types/shopOffer';
import { MAX_SHOP_PURCHASE_QUANTITY } from '../../src/kernel/types/inventory';
import { purchaseItems } from '../../src/modules/commerce/services/purchase';
import { createInventoryPort } from '../../src/modules/inventory/services/inventoryPort';
import { getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';
import { createEconomyPort } from '../../src/modules/economy/services/walletPort';

type ShopOfferType = 'PUBLISH_SHOP_OFFER' | 'CLOSE_SHOP_OFFER' | 'REDEEM_SHOP_OFFER' | 'SEND_OFFER_GIFT';
type ShopOfferCommand = { [K in ShopOfferType]: { type: K; payload: OfficeCommandPayloads[K] } }[ShopOfferType];
export const isShopOfferCommand = (
  command: EconomyCommandEnvelope,
): command is EconomyCommandEnvelope & ShopOfferCommand =>
  command.type === 'PUBLISH_SHOP_OFFER' ||
  command.type === 'CLOSE_SHOP_OFFER' ||
  command.type === 'REDEEM_SHOP_OFFER' ||
  command.type === 'SEND_OFFER_GIFT';

export async function offerGiftRelease(
  gift: AssetGift | undefined,
  findOffer: (id: string) => Promise<ShopOffer | null>,
  used: (id: string, buyer: string) => Promise<number>,
) {
  if (!gift?.shopOffer || gift.status === 'pending' || gift.status === 'claimed') return null;
  const { id, units } = gift.shopOffer;
  const before = await findOffer(id);
  if (!before || before.sold < units || (await used(id, gift.sender.id)) < units)
    throw new Error('Missing offer gift reservation');
  return { before, offer: { ...before, sold: before.sold - units }, quantity: -units, buyerId: gift.sender.id };
}

export function projectShopOffers(offers: readonly ShopOffer[], at: number) {
  return [...offers]
    .sort(
      (a, b) =>
        Number(b.active && b.endsAt > at) - Number(a.active && a.endsAt > at) ||
        b.startsAt - a.startsAt ||
        b.id.localeCompare(a.id),
    )
    .slice(0, SHOP_OFFER_LIST_LIMIT);
}
const integer = (value: number, min: number, max: number) =>
  Number.isSafeInteger(value) && value >= min && value <= max;

export async function prepareShopOfferOperation(options: {
  command: EconomyCommandEnvelope & ShopOfferCommand;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  now: number;
  timeZone?: string;
  findOffer: (id: string) => Promise<ShopOffer | null>;
  redeemedBy: (offer: string, actor: string) => Promise<number>;
  gifting?: {
    sender: AssetGiftParty;
    findRecipient: (username: string) => Promise<AssetGiftParty | null>;
    loadProfile: (id: string) => Promise<PlayerProfileState>;
    pendingSentCount: (id: string) => Promise<number>;
  };
}) {
  const { command, profile, world, now } = options;
  const { playerId, idempotencyKey } = command;
  const fail = (errorVi: string) => ({ ok: false as const, errorVi });
  let nextProfile = profile;
  let offer: ShopOffer;
  let before: ShopOffer | null = null;
  let quantity = 0;
  let coinsDelta = 0;
  let gift: AssetGift | null = null;
  let nextWorld = world;
  if (!command.payload || profile.playerId !== playerId) return fail('Phiên thao tác không hợp lệ.');
  if (command.type === 'PUBLISH_SHOP_OFFER') {
    const input = command.payload;
    if (
      !getItemDefinition(input.itemId, world.catalogRevisions)?.capabilities.shop ||
      !SHOP_OFFER_SECTIONS.includes(input.section) ||
      !integer(input.unitPrice, 0, SHOP_OFFER_MAX_PRICE) ||
      !integer(input.stockLimit, 1, SHOP_OFFER_MAX_STOCK) ||
      !integer(input.perBuyerLimit, 1, input.stockLimit) ||
      !integer(input.startsInMinutes, 0, SHOP_OFFER_MAX_DURATION_MINUTES) ||
      !integer(input.lastsMinutes, 1, SHOP_OFFER_MAX_DURATION_MINUTES)
    )
      return fail('Điều kiện ưu đãi không hợp lệ.');
    const rotation = input.rotation ?? 'once';
    if (!SHOP_ROTATIONS.includes(rotation) || (input.eventId != null && !SHOP_OFFER_EVENTS.includes(input.eventId))) {
      return fail('Lịch luân phiên hoặc sự kiện không hợp lệ.');
    }
    const bundle = input.bundleLines;
    if (
      bundle !== undefined &&
      (!Array.isArray(bundle) ||
        bundle.length < 2 ||
        bundle.length > SHOP_OFFER_MAX_BUNDLE_LINES ||
        bundle.some((line) => {
          if (!line || typeof line.itemId !== 'string') return true;
          const item = getItemDefinition(line.itemId, world.catalogRevisions);
          return (
            !item?.capabilities.shop ||
            !integer(line.quantity, 1, item.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1) ||
            !integer(line.unitPrice, 0, SHOP_OFFER_MAX_PRICE)
          );
        }) ||
        new Set(bundle.map((line) => line.itemId)).size !== bundle.length ||
        bundle[0].itemId !== input.itemId ||
        shopBundlePrice(bundle) !== input.unitPrice)
    )
      return fail('Thành phần hoặc giá gói không hợp lệ.');
    let startsAt = now + input.startsInMinutes * 60_000;
    if (input.edit !== undefined) {
      before = typeof input.edit?.offerId === 'string' ? await options.findOffer(input.edit.offerId) : null;
      if (!before || !before.active || before.endsAt <= now || before.revision !== input.edit.revision) {
        return fail('Ưu đãi đã thay đổi, hết hạn hoặc đã đóng.');
      }
      if (
        input.stockLimit < before.sold ||
        (before.sold > 0 &&
          (input.perBuyerLimit < before.perBuyerLimit ||
            input.itemId !== before.itemId ||
            JSON.stringify(bundle?.map(({ itemId, quantity }) => [itemId, quantity])) !==
              JSON.stringify(before.bundleLines?.map(({ itemId, quantity }) => [itemId, quantity]))))
      ) {
        return fail('Không thể đổi thành phần hoặc giảm hạn mức đã sử dụng.');
      }
      if (before.startsAt <= now && input.startsInMinutes === 0) startsAt = before.startsAt;
    }
    const endsAt =
      rotation === 'permanent'
        ? Date.UTC(9999, 11, 31)
        : now + input.startsInMinutes * 60_000 + input.lastsMinutes * 60_000;
    if (rotation !== 'once' && rotation !== 'permanent' && input.lastsMinutes < 7 * 1440) {
      return fail('Lịch luân phiên cần có ít nhất 7 ngày hiệu lực.');
    }
    offer = {
      id: before?.id ?? crypto.randomUUID(),
      itemId: input.itemId,
      section: input.section,
      unitPrice: input.unitPrice,
      stockLimit: input.stockLimit,
      perBuyerLimit: input.perBuyerLimit,
      sold: before?.sold ?? 0,
      startsAt,
      endsAt,
      revision: (before?.revision ?? 0) + 1,
      active: true,
      rotation,
      eventId: input.eventId ?? null,
      ...(bundle
        ? { bundleLines: bundle.map(({ itemId, quantity, unitPrice }) => ({ itemId, quantity, unitPrice })) }
        : {}),
    };
  } else {
    const { offerId, revision } = command.payload;
    before = typeof offerId === 'string' ? await options.findOffer(offerId) : null;
    if (!before || !before.active || before.revision !== revision) return fail('Ưu đãi đã thay đổi hoặc đã đóng.');
    if (command.type === 'CLOSE_SHOP_OFFER') {
      offer = { ...before, active: false, revision: before.revision + 1 };
    } else {
      quantity = command.payload.quantity;
      if (
        !shopOfferIsOpen(before, now, options.timeZone, world.activeSeasonalEvent) ||
        !integer(quantity, 1, MAX_SHOP_PURCHASE_QUANTITY) ||
        before.sold + quantity > before.stockLimit ||
        (await options.redeemedBy(before.id, playerId)) + quantity > before.perBuyerLimit
      ) {
        return fail('Ưu đãi chưa mở, đã hết hàng hoặc vượt hạn mức mỗi người.');
      }
      const draft = {
        read(id: string) {
          if (id !== playerId) throw new Error('Unexpected offer buyer');
          return nextProfile;
        },
        write(id: string, next: PlayerProfileState) {
          if (id !== playerId) throw new Error('Unexpected offer buyer');
          nextProfile = next;
        },
      };
      const tx = {
        get profile() {
          return nextProfile;
        },
        set profile(value: PlayerProfileState) {
          nextProfile = value;
        },
        inventory: createInventoryPort(draft, world.catalogRevisions),
        economy: createEconomyPort(draft),
        recordCommand: () => [...nextProfile.processedIdempotencyKeys, idempotencyKey].slice(-256),
      };
      const selected = before.bundleLines ?? [{ itemId: before.itemId, quantity: 1, unitPrice: before.unitPrice }];
      if (selected.some(({ itemId }) => !getItemDefinition(itemId, world.catalogRevisions)?.capabilities.shop)) {
        return fail('Một vật phẩm trong ưu đãi không còn được bán.');
      }
      const lines = selected.map((line) => ({ itemId: line.itemId, quantity: line.quantity * quantity }));
      if (command.type === 'SEND_OFFER_GIFT') {
        const { gifting } = options;
        const request = command.payload;
        if (
          !gifting ||
          gifting.sender.id !== playerId ||
          typeof request.recipientUsername !== 'string' ||
          !/^[\w.-]{1,80}$/.test(request.recipientUsername.trim()) ||
          typeof request.message !== 'string' ||
          request.message.length > ASSET_GIFT_MESSAGE_LIMIT ||
          !ASSET_GIFT_WRAPPINGS.includes(request.wrapping) ||
          (request.recognition !== undefined && !GIFT_RECOGNITION.includes(request.recognition)) ||
          (await gifting.pendingSentCount(playerId)) >= ASSET_GIFT_MAX_PENDING_PER_SENDER
        ) {
          return fail('Thông tin người nhận, lời nhắn hoặc hạn mức gửi quà không hợp lệ.');
        }
        const recipient = await gifting.findRecipient(request.recipientUsername.trim().toLowerCase());
        if (!recipient || recipient.id === playerId) return fail('Hãy chọn một đồng nghiệp đang hoạt động.');
        const recipientProfile = await gifting.loadProfile(recipient.id);
        if (recipientProfile.playerId !== recipient.id || recipientProfile.acceptsAssetGifts === false) {
          return fail('Đồng nghiệp này không nhận quà.');
        }
        const giftLines: AssetGiftLine[] = [];
        for (const line of selected) {
          const item = getItemDefinition(line.itemId, world.catalogRevisions)!;
          const count = line.quantity * quantity;
          if (!integer(count, 1, item.consumable ? MAX_SHOP_PURCHASE_QUANTITY : 1) || !item.capabilities.gift) {
            return fail('Gói chứa vật phẩm không thể tặng hoặc số lượng vượt giới hạn.');
          }
          giftLines.push({
            itemId: item.id,
            quantity: count,
            unitPrice: line.unitPrice,
            nameVi: item.nameVi,
            ...(!item.consumable
              ? {
                  purchasedAsset: {
                    itemId: item.id,
                    assetId: crypto.randomUUID(),
                    kind: 'instance' as const,
                    quantity: 1,
                    acquiredAt: now,
                    source: 'shop' as const,
                    definitionVersion: item.definitionVersion,
                    enhancement: 0,
                  },
                }
              : {}),
          });
        }
        const totalPaid = giftLines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
        if (
          totalPaid !== before.unitPrice * quantity ||
          !Number.isSafeInteger(totalPaid) ||
          tx.economy.balance(playerId) < totalPaid
        )
          return fail('Giá gói thay đổi hoặc không đủ Office Coins.');
        const id = crypto.randomUUID();
        if (totalPaid > 0)
          tx.economy.debit(playerId, {
            id: `shop-gift:${id}`,
            idempotencyKey,
            source: 'shop_gift',
            type: 'spend',
            amount: totalPaid,
            createdAt: now,
            labelVi: `Mua quà ưu đãi cho ${recipient.displayName}`,
          });
        gift = {
          id,
          sender: gifting.sender,
          recipient,
          source: 'shop',
          lines: giftLines,
          totalPaid,
          status: 'pending',
          message: request.message.trim(),
          wrapping: request.wrapping,
          recognition: request.recognition,
          createdAt: now,
          expiresAt: now + giftLifetimeMs(world.commercePolicy?.giftLifetimeDays),
          settledAt: null,
          shopOffer: { id: before.id, revision: before.revision, units: quantity },
        };
        nextProfile = { ...nextProfile, assetGifts: projectGiftBox([...(profile.assetGifts ?? []), gift], playerId) };
        coinsDelta = totalPaid ? -totalPaid : 0;
      } else {
        const prices = new Map(selected.map(({ itemId, unitPrice }) => [itemId, unitPrice]));
        const result = purchaseItems(playerId, lines, idempotencyKey, now, tx, prices);
        if (!result.ok) return result;
        nextProfile = {
          ...nextProfile,
          stats: {
            ...nextProfile.stats,
            itemsPurchased: nextProfile.stats.itemsPurchased + lines.reduce((sum, line) => sum + line.quantity, 0),
          },
        };
        coinsDelta = result.coinsDelta;
      }
      offer = { ...before, sold: before.sold + quantity };
    }
  }
  if (command.type === 'PUBLISH_SHOP_OFFER' || command.type === 'CLOSE_SHOP_OFFER') {
    nextWorld = {
      ...world,
      auditLogs: [
        ...world.auditLogs,
        {
          id: JSON.stringify(['shop-offer', playerId, idempotencyKey]),
          timestamp: now,
          actorId: playerId,
          action: command.type,
          detail: JSON.stringify({
            offerId: offer.id,
            previousRevision: before?.revision,
            revision: offer.revision,
            itemId: offer.itemId,
            unitPrice: offer.unitPrice,
            stockLimit: offer.stockLimit,
            perBuyerLimit: offer.perBuyerLimit,
            startsAt: offer.startsAt,
            endsAt: offer.endsAt,
            rotation: offer.rotation,
            eventId: offer.eventId,
            bundleLines: offer.bundleLines,
          }),
        },
      ].slice(-250),
    };
  }
  return {
    ok: true as const,
    before,
    offer,
    quantity,
    coinsDelta,
    gift,
    world: nextWorld,
    profile: {
      ...nextProfile,
      shopOffers: projectShopOffers(
        [...(profile.shopOffers ?? []).filter((entry) => entry.id !== offer.id), offer],
        now,
      ),
    },
  };
}
