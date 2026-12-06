import type { OfficeCommandHandlers } from '../../../kernel/contracts/OfficeTransaction';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import type { OfficeWorldState, PlayerProfileState } from '../../../kernel/ports/officeSave';
import { getItemDefinition } from '../domain/itemCatalog';
import { inventoryFromAssets, migrateInventoryAssets } from '../domain/inventoryAssets';
import { POLISHING_MATERIAL_ID, recycleYield, upgradeCost } from '../domain/assetProgression';
import { reservedInventoryAssets } from '../domain/assetReservations';

export function actionableAsset(
  profile: PlayerProfileState,
  world: OfficeWorldState,
  assetId: string,
  expectedLevel: number,
) {
  const assets = profile.inventoryAssets ?? migrateInventoryAssets(profile.playerId, profile.inventory);
  const target = assets.find((asset) => asset.assetId === assetId);
  const definition = target && getItemDefinition(target.itemId, world.catalogRevisions);
  if (
    !target ||
    !definition ||
    target.kind !== 'instance' ||
    target.enhancement !== expectedLevel ||
    profile.protectedCatalogItemIds?.includes(target.itemId)
  )
    return null;
  return reservedInventoryAssets(profile, world, assets).has(target.assetId) ? null : { target, definition, assets };
}

function withInventory(profile: PlayerProfileState, assets: InventoryAsset[]) {
  return { ...profile, inventoryAssets: assets, inventory: inventoryFromAssets(assets) };
}

export const assetProgressionCommands = {
  ENHANCE_ASSET: (tx, command, now) => {
    const { profile, world } = tx;
    const { playerId, idempotencyKey } = command;
    const { assetId, expectedLevel } = command.payload;
    const choice = actionableAsset(profile, world, assetId, expectedLevel);
    const quote = choice && upgradeCost(choice.target.enhancement);
    if (!choice?.definition.capabilities.enhance || !quote) {
      return { ok: false, profile, world, errorVi: 'Vật phẩm không thể nâng cấp, đang sử dụng, hoặc đã đổi cấp.' };
    }
    if (
      tx.economy.balance(playerId) < quote.coins ||
      tx.inventory.quantity(playerId, POLISHING_MATERIAL_ID) < quote.material
    ) {
      return { ok: false, profile, world, errorVi: 'Không đủ nguyên liệu hoặc Office Coins.' };
    }
    const used = tx.inventory.consumeItem(playerId, POLISHING_MATERIAL_ID, quote.material);
    if (!used.ok) return { ok: false, profile, world, errorVi: used.errorVi };
    tx.economy.debit(playerId, {
      id: JSON.stringify(['enhance', playerId, idempotencyKey]),
      idempotencyKey,
      createdAt: now,
      amount: quote.coins,
      type: 'spend',
      source: 'asset_enhancement',
      labelVi: `Nâng cấp ${choice.definition.nameVi}`,
    });
    const after = tx.profile.inventoryAssets!.map((asset) =>
      asset.assetId !== assetId ? asset : { ...asset, enhancement: asset.enhancement + 1 },
    );
    return {
      ok: true,
      world,
      coinsDelta: -quote.coins,
      profile: {
        ...withInventory(tx.profile, after),
        processedIdempotencyKeys: tx.recordCommand(playerId, idempotencyKey),
      },
    };
  },
  RECYCLE_ASSET: (tx, command, now) => {
    const { profile, world } = tx;
    const { playerId, idempotencyKey } = command;
    const { assetId, expectedLevel } = command.payload;
    const choice = actionableAsset(profile, world, assetId, expectedLevel);
    if (!choice?.definition.capabilities.recycle) {
      return { ok: false, profile, world, errorVi: 'Vật phẩm đang dùng, được bảo vệ hoặc không thể tái chế.' };
    }
    const yieldCount = recycleYield(choice.definition.rank);
    if (!Number.isSafeInteger(tx.inventory.quantity(playerId, POLISHING_MATERIAL_ID) + yieldCount)) {
      return { ok: false, profile, world, errorVi: 'Kho không chứa thêm nguyên liệu.' };
    }
    const discovered = new Set(
      profile.discoveredCatalogItemIds ??
        profile.inventory.filter((entry) => entry.quantity > 0).map((entry) => entry.itemId),
    );
    discovered.add(choice.target.itemId);
    tx.profile = {
      ...withInventory(
        profile,
        choice.assets.filter((asset) => asset.assetId !== assetId),
      ),
      discoveredCatalogItemIds: [...discovered],
    };
    tx.inventory.addItem(playerId, POLISHING_MATERIAL_ID, now, yieldCount, 'recycle');
    return {
      ok: true,
      world,
      profile: { ...tx.profile, processedIdempotencyKeys: tx.recordCommand(playerId, idempotencyKey) },
    };
  },
} satisfies OfficeCommandHandlers<'ENHANCE_ASSET' | 'RECYCLE_ASSET'>;
