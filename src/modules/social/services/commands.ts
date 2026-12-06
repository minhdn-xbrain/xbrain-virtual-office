import { DEFAULT_COMMERCE_POLICY } from '../../../kernel/types/economy';
import { getLocalDateKey } from '../../../kernel/types/dateKeys';
import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';

export const socialCommands = {
  SEND_GIFT: (tx, command, now) => {
    let { profile, world } = tx;
    const { payload } = command;
    const { itemId } = payload;
    const toPlayerId = 'toPlayerId' in payload ? payload.toPlayerId : payload.recipientId;
    const toPlayerName = 'toPlayerName' in payload ? payload.toPlayerName : payload.recipientName;
    const item = tx.inventory.getCatalogItem(command.playerId, itemId);
    if (typeof toPlayerId !== 'string' || !toPlayerId || toPlayerId.length > 180 || toPlayerId === command.playerId) {
      return { ok: false, errorVi: 'Hãy chọn người nhận khác.', profile, world };
    }
    if (!item?.capabilities.gift || item.category !== 'gift') {
      return { ok: false, errorVi: 'Vật phẩm này không phải quà tặng.', profile, world };
    }
    const consumed = tx.inventory.consumeItem(command.playerId, itemId, 1);
    if (!consumed.ok) {
      return { ok: false, errorVi: consumed.errorVi, profile, world };
    }
    const policy = world.commercePolicy ?? DEFAULT_COMMERCE_POLICY;
    const dateKey = getLocalDateKey(now, tx.timeZone);
    const recipients = profile.gestureRewardDay?.dateKey === dateKey ? profile.gestureRewardDay.recipientIds : [];
    const eligible =
      !toPlayerId.startsWith('npc') &&
      !toPlayerId.startsWith('guest:') &&
      recipients.length < policy.rewardedGesturesPerDay &&
      !recipients.includes(toPlayerId);
    const giftBonusOc = eligible ? policy.gestureReward : 0;
    if (giftBonusOc > 0) {
      tx.rewards.grant(command.playerId, {
        amount: giftBonusOc,
        source: 'gift_bonus',
        labelVi: `Thưởng gắn kết: tặng ${item.nameVi} cho ${toPlayerName}`,
        idempotencyKey: command.idempotencyKey,
        occurredAt: now,
      });
      tx.profile = { ...tx.profile, gestureRewardDay: { dateKey, recipientIds: [...recipients, toPlayerId] } };
    } else {
      tx.profile = {
        ...tx.profile,
        processedIdempotencyKeys: tx.recordCommand(command.playerId, command.idempotencyKey),
      };
    }
    profile = tx.profile;
    tx.publish('social.giftSent', { actorId: command.playerId, occurredAt: now, itemId, recipientId: toPlayerId });
    return {
      ok: true,
      coinsDelta: giftBonusOc,
      profile,
      world,
      meta: { toPlayerId, toPlayerName, itemId, itemNameVi: item.nameVi },
    };
  },
} satisfies OfficeCommandHandlers<'SEND_GIFT'>;
