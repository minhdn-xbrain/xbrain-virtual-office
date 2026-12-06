import type { AssetSource, InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import type { InventoryEntry } from '../../../kernel/types/inventory';
import { getItemDefinition } from './itemCatalog';

export function inventoryFromAssets(assets: readonly InventoryAsset[]): InventoryEntry[] {
  const result = new Map<string, InventoryEntry>();
  for (const asset of assets) {
    const previous = result.get(asset.itemId);
    const quantity = (previous?.quantity ?? 0) + asset.quantity;
    if (!Number.isSafeInteger(quantity)) throw new RangeError('Legacy inventory quantity exceeds safe limits');
    result.set(asset.itemId, { itemId: asset.itemId, quantity, acquiredAt: previous?.acquiredAt ?? asset.acquiredAt });
  }
  return [...result.values()];
}

export function migrateInventoryAssets(
  owner: string,
  inventory: readonly InventoryEntry[],
  source: 'legacy' | 'starter' = 'legacy',
): InventoryAsset[] {
  return inventory.flatMap((entry, ordinal) => {
    if (!Number.isSafeInteger(entry.quantity) || entry.quantity < 1) return [];
    const definition = getItemDefinition(entry.itemId);
    const kind =
      definition && !(definition.ownershipKind === 'instance' && entry.quantity > 1000)
        ? definition.ownershipKind
        : 'legacy';
    const count = kind === 'instance' ? entry.quantity : 1;
    return Array.from({ length: count }, (_, serial) => ({
      ...entry,
      quantity: kind === 'instance' ? 1 : entry.quantity,
      assetId: JSON.stringify([source, owner, ordinal, serial]),
      kind,
      source,
      definitionVersion: definition?.definitionVersion ?? 0,
      enhancement: 0,
    }));
  });
}

export function newInventoryAssets(
  itemId: string,
  quantity: number,
  acquiredAt: number,
  source: AssetSource,
  definition: ItemDefinition | undefined = getItemDefinition(itemId),
): InventoryAsset[] {
  const kind = definition?.ownershipKind ?? 'legacy';
  if (kind === 'entitlement' && quantity !== 1) throw new RangeError('Cannot duplicate an entitlement');
  if (kind === 'instance' && quantity > 1000)
    throw new RangeError('Cannot grant more than 1000 instances in one action');
  return Array.from({ length: kind === 'instance' ? quantity : 1 }, () => ({
    assetId: crypto.randomUUID(),
    kind,
    source,
    itemId,
    quantity: kind === 'instance' ? 1 : quantity,
    acquiredAt,
    definitionVersion: definition?.definitionVersion ?? 0,
    enhancement: 0,
  }));
}
