import type { InventoryEntry } from '../../../kernel/types/inventory';

export function getInventoryQuantity(inventory: InventoryEntry[], itemId: string): number {
  const entry = inventory.find((e) => e.itemId === itemId);
  return entry ? entry.quantity : 0;
}

export function consumeInventoryItem(
  inventory: InventoryEntry[],
  itemId: string,
  count = 1,
): { ok: boolean; inventory: InventoryEntry[]; errorVi?: string } {
  const qty = getInventoryQuantity(inventory, itemId);
  if (qty < count || count <= 0) {
    return { ok: false, inventory, errorVi: 'Bạn không đủ vật phẩm này trong kho.' };
  }
  const next: InventoryEntry[] = [];
  for (const entry of inventory) {
    if (entry.itemId === itemId) {
      const remaining = entry.quantity - count;
      if (remaining > 0) {
        next.push({ ...entry, quantity: remaining });
      }
    } else {
      next.push(entry);
    }
  }
  return { ok: true, inventory: next };
}
