import type { OfficeTransaction } from '../../../kernel/contracts/OfficeTransaction';
import type { EmployeeId, ItemId } from '../../../kernel/types/actor';
import {
  MAX_RECENT_SHOP_ORDERS,
  MAX_SHOP_CART_LINES,
  type QuotedShopCartLine,
  type ShopOrderLine,
} from '../../../kernel/types/inventory';
import { quoteShopPurchase } from '../domain/shopPricing';

export function purchaseItems(
  actorId: EmployeeId,
  lines: readonly QuotedShopCartLine[],
  idempotencyKey: string,
  now: number,
  tx: Pick<OfficeTransaction, 'economy' | 'inventory' | 'profile' | 'recordCommand'>,
  offerPrices?: ReadonlyMap<ItemId, number>,
): { ok: true; coinsDelta: number } | { ok: false; errorVi: string; errorCode?: 'SHOP_PRICE_CHANGED' } {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > MAX_SHOP_CART_LINES) {
    return { ok: false, errorVi: `Đơn hàng phải có từ 1 đến ${MAX_SHOP_CART_LINES} loại vật phẩm.` };
  }
  const ids = new Set<string>();
  const receiptLines: ShopOrderLine[] = [];
  let total = 0;
  for (const { itemId, quantity, expectedUnitPrice } of lines) {
    if (ids.has(itemId)) return { ok: false, errorVi: 'Đơn hàng chứa vật phẩm bị trùng.' };
    ids.add(itemId);
    const item = tx.inventory.getCatalogItem(actorId, itemId);
    if (!item?.capabilities.shop) return { ok: false, errorVi: 'Vật phẩm không bán trong cửa hàng.' };
    const unitPrice = offerPrices?.get(itemId) ?? item.price;
    if (expectedUnitPrice !== undefined && expectedUnitPrice !== unitPrice) {
      return {
        ok: false,
        errorCode: 'SHOP_PRICE_CHANGED',
        errorVi: 'Giá đã thay đổi. Hãy xem và xác nhận lại giá mới.',
      };
    }
    const quote = quoteShopPurchase(unitPrice, quantity, item.consumable);
    if (!quote.ok) return quote;
    const owned = tx.inventory.quantity(actorId, itemId);
    if (!Number.isSafeInteger(owned + quantity)) return { ok: false, errorVi: 'Kho đồ đã đạt giới hạn số lượng.' };
    if (!item.consumable && owned > 0) return { ok: false, errorVi: `Bạn đã sở hữu ${item.nameVi}.` };
    receiptLines.push({ itemId, quantity, nameVi: item.nameVi, unitPrice });
    total += quote.total;
    if (!Number.isSafeInteger(total)) return { ok: false, errorVi: 'Tổng giá trị đơn hàng không hợp lệ.' };
  }
  const balance = tx.economy.balance(actorId);
  if (balance < total) {
    return { ok: false, errorVi: `Không đủ Office Coins (cần ${total} OC, hiện có ${balance} OC).` };
  }
  const [first] = receiptLines;
  const label = first.quantity === 1 ? first.nameVi : `${first.quantity} × ${first.nameVi}`;
  // Validate the whole order above before writing to the shared command draft.
  if (total > 0) {
    tx.economy.debit(actorId, {
      id: JSON.stringify(['shop_purchase', actorId, idempotencyKey]),
      idempotencyKey,
      type: 'spend',
      amount: total,
      source: 'shop_purchase',
      labelVi: lines.length === 1 ? `Mua ${label}` : `Mua giỏ hàng (${lines.length} loại vật phẩm)`,
      createdAt: now,
    });
  }
  for (const { itemId, quantity } of lines) tx.inventory.addItem(actorId, itemId, now, quantity, 'shop');
  tx.profile = {
    ...tx.profile,
    recentShopOrders: [
      { id: idempotencyKey, createdAt: now, total, lines: receiptLines },
      ...(tx.profile.recentShopOrders ?? []),
    ].slice(0, MAX_RECENT_SHOP_ORDERS),
    processedIdempotencyKeys: tx.recordCommand(actorId, idempotencyKey),
  };
  return { ok: true, coinsDelta: total === 0 ? 0 : -total };
}
