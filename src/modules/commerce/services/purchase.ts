import type { OfficeTransaction } from '../../../kernel/contracts/OfficeTransaction';
import type { EmployeeId, ItemId } from '../../../kernel/types/actor';

export function purchaseItem(
  actorId: EmployeeId,
  itemId: ItemId,
  idempotencyKey: string,
  now: number,
  tx: Pick<OfficeTransaction, 'economy' | 'inventory' | 'profile' | 'recordCommand'>,
): { ok: true; coinsDelta: number } | { ok: false; errorVi: string } {
  const item = tx.inventory.getCatalogItem(actorId, itemId);
  if (!item) return { ok: false, errorVi: 'Vật phẩm không tồn tại trong cửa hàng.' };
  const price = Math.max(0, Math.floor(item.price));
  if (!item.consumable && tx.inventory.quantity(actorId, itemId) > 0) {
    return { ok: false, errorVi: 'Bạn đã sở hữu vật phẩm này rồi.' };
  }
  const balance = tx.economy.balance(actorId);
  if (balance < price) {
    return { ok: false, errorVi: `Không đủ Office Coins (cần ${price} OC, hiện có ${balance} OC).` };
  }
  tx.economy.debit(actorId, {
    id: `tx-buy-${now}-${itemId}`,
    idempotencyKey,
    type: 'spend',
    amount: price,
    source: 'shop_purchase',
    labelVi: `Mua ${item.nameVi}`,
    createdAt: now,
  });
  tx.inventory.addItem(actorId, itemId, now);
  tx.profile = {
    ...tx.profile,
    processedIdempotencyKeys: tx.recordCommand(actorId, idempotencyKey),
  };
  return { ok: true, coinsDelta: -price };
}
