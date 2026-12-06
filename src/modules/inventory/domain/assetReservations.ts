import type { OfficeWorldState, PlayerProfileState } from '../../../kernel/ports/officeSave';
import type { DeskSlotId } from '../../../kernel/types/customization';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { migrateInventoryAssets } from './inventoryAssets';

export function reservedInventoryAssets(
  profile: PlayerProfileState,
  world: OfficeWorldState,
  assets = profile.inventoryAssets ?? migrateInventoryAssets(profile.playerId, profile.inventory),
  excluding?: { deskId?: string; pet?: boolean },
) {
  const used = new Set<string>();
  const unassigned: string[] = [];
  const byId = new Map(assets.map((asset) => [asset.assetId, asset]));
  const reserve = (itemId: string, assetId?: string) => {
    if (assetId && byId.get(assetId)?.itemId === itemId && !used.has(assetId)) used.add(assetId);
    else unassigned.push(itemId);
  };
  const pet = profile.equippedPet;
  if (pet && !excluding?.pet) {
    reserve(pet.petId, pet.petAssetId);
    if (pet.accessoryId) reserve(pet.accessoryId, pet.accessoryAssetId);
  }
  for (const layout of Object.values(world.deskLayouts)) {
    if (layout.ownerId !== profile.playerId || layout.deskId === excluding?.deskId) continue;
    for (const [slot, itemId] of Object.entries(layout.slots)) {
      if (itemId)
        reserve(
          itemId,
          layout.deskId === profile.claimedDeskId ? profile.deskPlacementAssetIds?.[slot as DeskSlotId] : undefined,
        );
    }
  }
  const totals = new Map<string, number>();
  for (const itemId of unassigned) totals.set(itemId, (totals.get(itemId) ?? 0) + 1);
  const held = new Map<string, number>();
  for (const asset of assets) {
    if (used.has(asset.assetId)) held.set(asset.assetId, 1);
    else {
      const slots = totals.get(asset.itemId) ?? 0;
      if (slots) {
        const quantity = Math.min(asset.quantity, slots);
        held.set(asset.assetId, quantity);
        totals.set(asset.itemId, slots - quantity);
      }
    }
  }
  return held;
}

export function isInventoryAssetReserved(profile: PlayerProfileState, world: OfficeWorldState, asset: InventoryAsset) {
  return reservedInventoryAssets(profile, world).has(asset.assetId);
}
