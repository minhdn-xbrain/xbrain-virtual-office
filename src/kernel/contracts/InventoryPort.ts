import type { EmployeeId, ItemId } from '../types/actor';
import type { AssetSelection, AssetSource, InventoryAsset, ItemDefinition } from '../types/inventoryAsset';

export interface InventoryPort {
  getCatalogItem(actorId: EmployeeId, itemId: ItemId, version?: number): ItemDefinition | undefined;
  quantity(actorId: EmployeeId, itemId: ItemId): number;
  assets(actorId: EmployeeId): readonly InventoryAsset[];
  reservations(actorId: EmployeeId, excluding?: { deskId?: string; pet?: boolean }): ReadonlyMap<string, number>;
  addItem(actorId: EmployeeId, itemId: ItemId, acquiredAt: number, quantity?: number, source?: AssetSource): void;
  takeCommerceInstance(actorId: EmployeeId, itemId: ItemId, selected: AssetSelection): InventoryAsset | null;
  takeWorldItem(
    actorId: EmployeeId,
    itemId: ItemId,
    legacyReservedQuantity?: number,
    selected?: AssetSelection,
  ): InventoryAsset | null;
  restoreWorldItem(actorId: EmployeeId, asset: InventoryAsset): void;
  consumeItem(actorId: EmployeeId, itemId: ItemId, quantity: number): { ok: boolean; errorVi?: string };
}
