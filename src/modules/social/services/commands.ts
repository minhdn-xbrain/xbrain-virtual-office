import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';

export const socialCommands = {
  SEND_GIFT: (tx, command, now) => {
    let { profile, world } = tx;
    const { payload } = command;
    const { itemId } = payload;
    const toPlayerId = 'toPlayerId' in payload ? payload.toPlayerId : payload.recipientId;
    const toPlayerName = 'toPlayerName' in payload ? payload.toPlayerName : payload.recipientName;
    const item = tx.inventory.getCatalogItem(command.playerId, itemId);
    if (!item || item.category !== 'gift') {
      return { ok: false, errorVi: 'Vật phẩm này không phải quà tặng.', profile, world };
    }
    const consumed = tx.inventory.consumeItem(command.playerId, itemId, 1);
    if (!consumed.ok) {
      return { ok: false, errorVi: consumed.errorVi, profile, world };
    }
    const giftBonusOc = 10;
    tx.rewards.grant(command.playerId, {
      amount: giftBonusOc,
      source: 'gift_bonus',
      labelVi: `Thưởng gắn kết: tặng ${item.nameVi} cho ${toPlayerName}`,
      idempotencyKey: command.idempotencyKey,
      occurredAt: now,
    });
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
