import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';
import { purchaseItem } from './purchase';

export const commerceCommands = {
  PURCHASE_ITEM: (tx, command, now) => {
    let { profile, world } = tx;
    const { itemId } = command.payload;
    const res = purchaseItem(command.playerId, itemId, command.idempotencyKey, now, tx);
    if (!res.ok) {
      return { ok: false, errorVi: res.errorVi, profile, world };
    }
    profile = tx.profile;
    tx.publish('commerce.itemPurchased', { actorId: command.playerId, occurredAt: now, itemId });
    return { ok: true, coinsDelta: res.coinsDelta, profile, world };
  },
} satisfies OfficeCommandHandlers<'PURCHASE_ITEM'>;
