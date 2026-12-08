import type { CatalogRevision } from '../../../kernel/types/catalogManagement';
import type { ItemId } from '../../../kernel/types/actor';
import type { AssetSource, InventoryAsset } from '../../../kernel/types/inventoryAsset';
import type { InventoryPort } from '../../../kernel/contracts/InventoryPort';
import type { ProfileDraft } from '../../../kernel/contracts/OfficeTransaction';
import { actionableAsset } from './assetProgression';
import type { OfficeWorldState, PlayerProfileState } from '../../../kernel/ports/officeSave';
import { getItemDefinition } from '../domain/itemCatalog';
import { inventoryFromAssets, migrateInventoryAssets, newInventoryAssets } from '../domain/inventoryAssets';
import { reservedInventoryAssets } from '../domain/assetReservations';

function rememberDiscovery(
  ids: string[] | undefined,
  itemId: ItemId,
  history?: readonly CatalogRevision[],
): string[] | undefined {
  if (!getItemDefinition(itemId, history) || ids?.includes(itemId)) return ids;
  return [...(ids ?? []), itemId];
}
function owned(profile: PlayerProfileState) {
  return profile.inventoryAssets ?? migrateInventoryAssets(profile.playerId, profile.inventory);
}

export function createInventoryPort(
  draft: ProfileDraft,
  history?: readonly CatalogRevision[],
  world?: OfficeWorldState,
): InventoryPort {
  function write(profile: PlayerProfileState, assets: InventoryAsset[], itemId: ItemId) {
    draft.write(profile.playerId, {
      ...profile,
      inventoryAssets: assets,
      inventory: inventoryFromAssets(assets),
      discoveredCatalogItemIds: rememberDiscovery(profile.discoveredCatalogItemIds, itemId, history),
    });
  }
  return {
    getCatalogItem: (_actorId, itemId, version) => getItemDefinition(itemId, history, version),
    quantity: (actorId, itemId) =>
      owned(draft.read(actorId)).reduce((sum, asset) => sum + (asset.itemId === itemId ? asset.quantity : 0), 0),
    assets: (actorId) => owned(draft.read(actorId)),
    reservations: (actorId, excluding) => {
      const profile = draft.read(actorId);
      return world ? reservedInventoryAssets(profile, world, owned(profile), excluding) : new Map();
    },
    addItem: (actorId, itemId, acquiredAt, quantity = 1, source: AssetSource = 'other') => {
      if (!Number.isSafeInteger(quantity) || quantity < 1) throw new RangeError('Invalid inventory grant quantity');
      const profile = draft.read(actorId);
      const assets = owned(profile);
      const definition = getItemDefinition(itemId, history);
      if (definition?.ownershipKind === 'entitlement' && assets.some((asset) => asset.itemId === itemId)) {
        throw new RangeError('Entitlement is already owned');
      }
      // Merge only fungible stock with compatible provenance, never independently owned instances.
      const stack = assets.findIndex(
        (asset) =>
          asset.itemId === itemId &&
          asset.kind === 'stack' &&
          asset.source === source &&
          asset.definitionVersion === (definition?.definitionVersion ?? 0),
      );
      const next =
        stack < 0
          ? [...assets, ...newInventoryAssets(itemId, quantity, acquiredAt, source, definition)]
          : assets.map((asset, index) => (index === stack ? { ...asset, quantity: asset.quantity + quantity } : asset));
      write(profile, next, itemId);
    },
    consumeItem: (actorId, itemId, quantity) => {
      const profile = draft.read(actorId);
      if (profile.protectedCatalogItemIds?.includes(itemId))
        return { ok: false, errorVi: 'Vật phẩm đang được bảo vệ.' };
      if (!Number.isSafeInteger(quantity) || quantity < 1)
        return { ok: false, errorVi: 'Số lượng vật phẩm không hợp lệ.' };
      let remaining = quantity;
      const next = owned(profile).flatMap((asset) => {
        if (remaining === 0 || asset.itemId !== itemId || (asset.kind !== 'stack' && asset.kind !== 'legacy'))
          return [asset];
        const take = Math.min(remaining, asset.quantity);
        remaining -= take;
        return take < asset.quantity ? [{ ...asset, quantity: asset.quantity - take }] : [];
      });
      if (remaining > 0) return { ok: false, errorVi: 'Bạn không có đủ vật phẩm tiêu hao.' };
      write(profile, next, itemId);
      return { ok: true };
    },
    takeCommerceInstance: (actorId, itemId, selected) => {
      if (!world || !selected || typeof selected.assetId !== 'string' || !Number.isSafeInteger(selected.expectedLevel))
        return null;
      const profile = draft.read(actorId);
      const choice = actionableAsset(profile, world, selected.assetId, selected.expectedLevel);
      if (!choice || choice.target.itemId !== itemId || choice.definition.binding !== 'unbound') return null;
      write(
        profile,
        choice.assets.filter((asset) => asset.assetId !== choice.target.assetId),
        itemId,
      );
      return choice.target;
    },
    takeWorldItem: (actorId, itemId, legacyReservedQuantity, selectedAsset) => {
      const profile = draft.read(actorId);
      if (profile.protectedCatalogItemIds?.includes(itemId) || !getItemDefinition(itemId, history)?.capabilities.drop)
        return null;
      const assets = owned(profile);
      const placements = world ? reservedInventoryAssets(profile, world, assets) : undefined;
      // World-backed operations reserve by asset ID. Only the legacy path needs a SKU quantity.
      if (!placements && legacyReservedQuantity === undefined) return null;
      let reserved = legacyReservedQuantity ?? 0;
      const index = assets.findIndex((asset) => {
        if (
          asset.itemId !== itemId ||
          asset.kind === 'entitlement' ||
          (selectedAsset &&
            (asset.kind !== 'instance' ||
              asset.assetId !== selectedAsset.assetId ||
              asset.enhancement !== selectedAsset.expectedLevel))
        )
          return false;
        if (placements) return asset.quantity > (placements.get(asset.assetId) ?? 0);
        if (asset.quantity > reserved) return true;
        reserved -= asset.quantity;
        return false;
      });
      if (index < 0) return null;
      const selected = assets[index];
      const held = {
        ...selected,
        quantity: 1,
        assetId: selected.quantity > 1 ? crypto.randomUUID() : selected.assetId,
      };
      write(
        profile,
        assets.flatMap((asset, i) =>
          i !== index ? [asset] : asset.quantity > 1 ? [{ ...asset, quantity: asset.quantity - 1 }] : [],
        ),
        itemId,
      );
      return held;
    },
    restoreWorldItem: (actorId, asset) => {
      const profile = draft.read(actorId);
      const assets = owned(profile);
      if (assets.some((existing) => existing.assetId === asset.assetId))
        throw new RangeError('World asset already owned');
      write(profile, [...assets, asset], asset.itemId);
    },
  };
}
