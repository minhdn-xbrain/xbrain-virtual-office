import { MAX_SHOP_PURCHASE_QUANTITY } from '../../../kernel/types/inventory';

type ShopQuote = { ok: true; total: number } | { ok: false; errorVi: string };

export function quoteShopPurchase(unitPrice: number, quantity: number, consumable: boolean): ShopQuote {
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_SHOP_PURCHASE_QUANTITY) {
    return { ok: false, errorVi: `Số lượng phải từ 1 đến ${MAX_SHOP_PURCHASE_QUANTITY}.` };
  }
  if (!consumable && quantity !== 1) {
    return { ok: false, errorVi: 'Chỉ có thể mua một vật phẩm loại này mỗi lần.' };
  }
  const total = unitPrice * quantity;
  if (!Number.isSafeInteger(unitPrice) || unitPrice < 0 || !Number.isSafeInteger(total)) {
    return { ok: false, errorVi: 'Giá vật phẩm không hợp lệ.' };
  }
  return { ok: true, total };
}
