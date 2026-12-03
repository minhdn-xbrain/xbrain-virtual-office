import type { EmployeeId, ItemId } from '../types/actor';
import type { CatalogItem } from '../types/inventory';

export interface InventoryPort {
  getCatalogItem(actorId: EmployeeId, itemId: ItemId): CatalogItem | undefined;
  quantity(actorId: EmployeeId, itemId: ItemId): number;
  addItem(actorId: EmployeeId, itemId: ItemId, acquiredAt: number): void;
  consumeItem(actorId: EmployeeId, itemId: ItemId, quantity: number): { ok: boolean; errorVi?: string };
}
