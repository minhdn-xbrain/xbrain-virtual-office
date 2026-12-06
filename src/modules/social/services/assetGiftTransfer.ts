import type { PlayerProfileState } from '../../../kernel/ports/officeSave';
import type { InventoryPort } from '../../../kernel/contracts/InventoryPort';
import type { EconomyPort } from '../../../kernel/contracts/EconomyPort';
import { MAX_SHOP_PURCHASE_QUANTITY } from '../../../kernel/types/inventory';
import {
  giftLifetimeMs,
  ASSET_GIFT_MAX_LINES,
  ASSET_GIFT_MESSAGE_LIMIT,
  ASSET_GIFT_WRAPPINGS,
  ASSET_TRADE_MAX_COINS,
  GIFT_RECOGNITION,
  type AssetGift,
  type AssetGiftDecision,
  type AssetGiftLine,
  type AssetGiftParty,
  type AssetGiftRequest,
} from '../../../kernel/types/assetGift';

type Denial = { ok: false; errorVi: string };
type Success = { ok: true; gift: AssetGift; coinsDelta?: number };
type Access = { inventory: InventoryPort; economy: EconomyPort };
const deny = (errorVi: string): Denial => ({ ok: false, errorVi });

export function createAssetGift(args: {
  id: string;
  sender: AssetGiftParty;
  recipient: AssetGiftParty;
  recipientProfile: PlayerProfileState;
  request: AssetGiftRequest;
  at: number;
  commandKey: string;
  access: Access;
  canBuy: boolean;
  lifetimeDays?: number;
}): Success | Denial {
  const { id, sender, recipient, recipientProfile, request, at, commandKey, access, canBuy } = args;
  const { inventory, economy } = access;
  if (sender.id === recipient.id || recipientProfile.playerId !== recipient.id)
    return deny('Hãy chọn một đồng nghiệp khác.');
  if (recipientProfile.acceptsAssetGifts === false) return deny('Đồng nghiệp này không nhận quà.');
  if (
    (request.source !== 'inventory' && request.source !== 'shop') ||
    (request.source === 'shop' && !canBuy) ||
    !Array.isArray(request.lines) ||
    !request.lines.length ||
    request.lines.length > ASSET_GIFT_MAX_LINES ||
    !ASSET_GIFT_WRAPPINGS.includes(request.wrapping) ||
    typeof request.message !== 'string' ||
    request.message.length > ASSET_GIFT_MESSAGE_LIMIT ||
    (request.recognition !== undefined &&
      (!GIFT_RECOGNITION.includes(request.recognition) || request.trade !== undefined))
  )
    return deny('Thông tin quà tặng không hợp lệ.');
  const lines: AssetGiftLine[] = [];
  const seen = new Set<string>();
  let totalPaid = 0;
  for (const entry of request.lines) {
    if (!entry || typeof entry.itemId !== 'string') return deny('Vật phẩm quà không hợp lệ.');
    const { itemId, quantity, instance } = entry;
    const item = inventory.getCatalogItem(sender.id, itemId);
    if (
      !item ||
      item.binding !== 'unbound' ||
      !(request.trade ? item.capabilities.trade : item.capabilities.gift) ||
      (request.source === 'inventory' && (item.ownershipKind === 'instance') !== Boolean(instance)) ||
      (request.source === 'shop' && (!item.capabilities.shop || instance !== undefined)) ||
      (item.ownershipKind === 'instance' && quantity !== 1) ||
      seen.has(itemId) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_SHOP_PURCHASE_QUANTITY
    ) {
      return deny('Vật phẩm hoặc số lượng quà không hợp lệ.');
    }
    if (request.source === 'inventory' && inventory.quantity(sender.id, itemId) < quantity)
      return deny('Không đủ vật phẩm trong kho.');
    const unitPrice = request.source === 'shop' ? item.price : 0;
    if (!Number.isSafeInteger(unitPrice) || unitPrice < 0) return deny('Giá quà tặng không hợp lệ.');
    if (request.source === 'shop' && entry.expectedUnitPrice !== undefined && entry.expectedUnitPrice !== unitPrice) {
      return deny('Giá quà đã thay đổi. Hãy tải lại cửa hàng trước khi xác nhận.');
    }
    totalPaid += unitPrice * quantity;
    if (!Number.isSafeInteger(totalPaid)) return deny('Tổng giá quà tặng không hợp lệ.');
    lines.push({
      itemId,
      quantity,
      unitPrice,
      nameVi: item.nameVi,
      ...(instance ? { instance } : {}),
      ...(request.source === 'shop' && item.ownershipKind === 'instance'
        ? {
            purchasedAsset: {
              assetId: crypto.randomUUID(),
              itemId,
              quantity: 1,
              kind: 'instance',
              source: 'shop',
              definitionVersion: item.definitionVersion,
              enhancement: 0,
              acquiredAt: at,
            },
          }
        : {}),
    });
    seen.add(itemId);
  }
  let trade: AssetGift['trade'] = null;
  if (request.trade !== undefined) {
    const terms = request.trade;
    if (
      request.source !== 'inventory' ||
      !terms ||
      !Array.isArray(terms.requested) ||
      !terms.requested.length ||
      terms.requested.length > ASSET_GIFT_MAX_LINES ||
      ![terms.offerCoins, terms.requestCoins].every(
        (amount) => Number.isSafeInteger(amount) && amount >= 0 && amount <= ASSET_TRADE_MAX_COINS,
      )
    ) {
      return deny('Điều khoản trao đổi không hợp lệ.');
    }
    const requested: AssetGiftLine[] = [];
    const seenRequested = new Set<string>();
    for (const entry of terms.requested) {
      if (
        !entry ||
        typeof entry.itemId !== 'string' ||
        seenRequested.has(entry.itemId) ||
        !Number.isSafeInteger(entry.quantity) ||
        entry.quantity < 1 ||
        entry.quantity > MAX_SHOP_PURCHASE_QUANTITY
      ) {
        return deny('Vật phẩm muốn nhận không hợp lệ.');
      }
      const item = inventory.getCatalogItem(sender.id, entry.itemId);
      if (
        !item?.capabilities.trade ||
        (entry.instance
          ? item.consumable ||
            entry.quantity !== 1 ||
            typeof entry.instance.assetId !== 'string' ||
            !entry.instance.assetId ||
            entry.instance.assetId.length > 180 ||
            !Number.isInteger(entry.instance.expectedLevel) ||
            entry.instance.expectedLevel < 0 ||
            entry.instance.expectedLevel > 100
          : !item.consumable)
      ) {
        return deny('Vật phẩm muốn nhận không hợp lệ.');
      }
      seenRequested.add(entry.itemId);
      requested.push({
        itemId: entry.itemId,
        quantity: entry.quantity,
        unitPrice: 0,
        nameVi: item.nameVi,
        ...(entry.instance
          ? { instance: { assetId: entry.instance.assetId, expectedLevel: entry.instance.expectedLevel } }
          : {}),
      });
    }
    trade = { requested, offerCoins: terms.offerCoins, requestCoins: terms.requestCoins };
  }
  const debited = totalPaid + (trade?.offerCoins ?? 0);
  if (debited > economy.balance(sender.id)) return deny('Không đủ Office Coins.');
  if (request.source === 'inventory') {
    for (const line of lines) {
      if (line.instance) {
        const owned = inventory.takeCommerceInstance(sender.id, line.itemId, line.instance);
        if (!owned) return deny('Vật phẩm được bảo vệ, đang sử dụng hoặc không còn đúng cấp.');
        line.heldAsset = owned;
        delete line.instance;
      } else {
        const result = inventory.consumeItem(sender.id, line.itemId, line.quantity);
        if (!result.ok) return deny(result.errorVi ?? 'Không thể giữ vật phẩm.');
      }
    }
  } else if (totalPaid > 0) {
    economy.debit(sender.id, {
      id: `shop-gift:${id}`,
      idempotencyKey: commandKey,
      createdAt: at,
      amount: totalPaid,
      source: 'shop_gift',
      type: 'spend',
      labelVi: `Mua quà cho ${recipient.displayName}`,
    });
  }
  if (trade?.offerCoins)
    economy.debit(sender.id, {
      id: `trade-hold:${id}`,
      idempotencyKey: commandKey,
      createdAt: at,
      amount: trade.offerCoins,
      source: 'trade_hold',
      type: 'spend',
      labelVi: 'Giữ xu cho đề nghị trao đổi',
    });
  return {
    ok: true,
    coinsDelta: debited === 0 ? 0 : -debited,
    gift: {
      id,
      sender,
      recipient,
      status: 'pending',
      source: request.source,
      message: request.message.trim(),
      wrapping: request.wrapping,
      recognition: request.recognition,
      createdAt: at,
      expiresAt: at + giftLifetimeMs(args.lifetimeDays),
      settledAt: null,
      totalPaid,
      lines,
      trade,
    },
  };
}

export function settleAssetGift(args: {
  actorId: string;
  gift: AssetGift;
  decision: AssetGiftDecision;
  at: number;
  access: Access;
}): Success | Denial {
  const { actorId, gift, decision, at, access } = args;
  if (gift.status !== 'pending') return deny('Quà này đã được xử lý.');
  const sender = gift.sender.id;
  const recipient = gift.recipient.id;
  const expired = at >= gift.expiresAt;
  let status: AssetGift['status'];
  switch (decision) {
    case 'claim':
      if (actorId !== recipient || expired) return deny('Bạn không thể nhận quà này.');
      status = 'claimed';
      break;
    case 'decline':
      if (actorId !== recipient || expired) return deny('Bạn không thể từ chối quà này.');
      status = 'declined';
      break;
    case 'cancel':
      if (actorId !== sender || expired) return deny('Bạn không thể hủy quà này.');
      status = 'cancelled';
      break;
    case 'reclaim-expired':
      if ((actorId !== sender && actorId !== recipient) || !expired) return deny('Quà không thể hoàn lại.');
      status = 'expired';
      break;
    default:
      return deny('Hành động quà tặng không hợp lệ.');
  }
  const trade = gift.trade;
  if (trade && status === 'claimed') {
    if (
      access.economy.balance(recipient) < trade.requestCoins ||
      !Number.isSafeInteger(access.economy.balance(sender) + trade.requestCoins) ||
      !Number.isSafeInteger(access.economy.balance(recipient) - trade.requestCoins + trade.offerCoins)
    ) {
      return deny('Không đủ Office Coins để trao đổi.');
    }
    // Reserve everything required from the recipient in the same draft before making any grant.
    const requestedHolds = new Map<string, import('../../../kernel/types/inventoryAsset').InventoryAsset>();
    for (const line of trade.requested) {
      if (!access.inventory.getCatalogItem(recipient, line.itemId)?.capabilities.trade)
        return deny('Vật phẩm yêu cầu đã ngừng trao đổi.');
      if (!Number.isSafeInteger(access.inventory.quantity(sender, line.itemId) + line.quantity)) {
        return deny('Kho không thể chứa thêm vật phẩm này.');
      }
      if (line.instance) {
        const owned = access.inventory.takeCommerceInstance(recipient, line.itemId, line.instance);
        if (!owned) return deny('Bản thể yêu cầu không thuộc người nhận, đang dùng, được bảo vệ hoặc đã đổi cấp.');
        requestedHolds.set(line.itemId, owned);
      } else {
        const consumed = access.inventory.consumeItem(recipient, line.itemId, line.quantity);
        if (!consumed.ok) return deny(consumed.errorVi ?? 'Không thể chuyển vật phẩm được yêu cầu.');
      }
    }
    if (
      gift.lines.some(
        (line) => !Number.isSafeInteger(access.inventory.quantity(recipient, line.itemId) + line.quantity),
      )
    ) {
      return deny('Kho không thể nhận thêm vật phẩm.');
    }
    for (const line of trade.requested) {
      const held = requestedHolds.get(line.itemId);
      if (held) access.inventory.restoreWorldItem(sender, held);
      else access.inventory.addItem(sender, line.itemId, at, line.quantity, 'trade');
    }
    for (const line of gift.lines) {
      if (line.heldAsset) access.inventory.restoreWorldItem(recipient, line.heldAsset);
      else access.inventory.addItem(recipient, line.itemId, at, line.quantity, 'trade');
    }
    if (trade.requestCoins) {
      const id = `trade-request:${gift.id}`;
      access.economy.debit(recipient, {
        id,
        idempotencyKey: id,
        amount: trade.requestCoins,
        createdAt: at,
        source: 'trade_settlement',
        type: 'spend',
        labelVi: 'Trả xu khi nhận đề nghị trao đổi',
      });
      access.economy.credit(sender, {
        id,
        idempotencyKey: id,
        amount: trade.requestCoins,
        createdAt: at,
        source: 'trade_settlement',
        type: 'earn',
        labelVi: 'Nhận xu qua trao đổi',
      });
    }
    if (trade.offerCoins) {
      const id = `trade-offer:${gift.id}`;
      access.economy.credit(recipient, {
        id,
        idempotencyKey: id,
        amount: trade.offerCoins,
        createdAt: at,
        source: 'trade_settlement',
        type: 'earn',
        labelVi: 'Nhận xu giữ trước cho trao đổi',
      });
    }
    return { ok: true, gift: { ...gift, status, settledAt: at }, coinsDelta: trade.offerCoins - trade.requestCoins };
  }
  if (status === 'claimed' || gift.source === 'inventory') {
    const owner = status === 'claimed' ? recipient : sender;
    if (
      gift.lines.some((line) => !Number.isSafeInteger(access.inventory.quantity(owner, line.itemId) + line.quantity))
    ) {
      return deny('Kho không thể chứa thêm vật phẩm này.');
    }
    for (const line of gift.lines) {
      if (line.heldAsset || line.purchasedAsset)
        access.inventory.restoreWorldItem(owner, (line.heldAsset ?? line.purchasedAsset)!);
      else access.inventory.addItem(owner, line.itemId, at, line.quantity, status === 'claimed' ? 'gift' : 'refund');
    }
  } else if (gift.totalPaid > 0) {
    if (!Number.isSafeInteger(access.economy.balance(sender) + gift.totalPaid))
      return deny('Ví không thể nhận tiền hoàn.');
    access.economy.credit(sender, {
      id: `asset-gift-refund:${gift.id}`,
      idempotencyKey: `asset-gift-refund:${gift.id}`,
      amount: gift.totalPaid,
      createdAt: at,
      source: 'shop_gift_refund',
      type: 'earn',
      labelVi: 'Hoàn tiền quà tặng',
    });
  }
  if (status !== 'claimed' && trade?.offerCoins) {
    if (!Number.isSafeInteger(access.economy.balance(sender) + trade.offerCoins))
      return deny('Ví không thể nhận tiền hoàn.');
    const id = `trade-return:${gift.id}`;
    access.economy.credit(sender, {
      id,
      idempotencyKey: id,
      amount: trade.offerCoins,
      createdAt: at,
      source: 'trade_refund',
      type: 'earn',
      labelVi: 'Hoàn xu giữ cho trao đổi',
    });
  }
  const refundedToActor = status !== 'claimed' && actorId === sender ? gift.totalPaid + (trade?.offerCoins ?? 0) : 0;
  return { ok: true, gift: { ...gift, status, settledAt: at }, coinsDelta: refundedToActor };
}
