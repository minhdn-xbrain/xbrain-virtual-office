import type { InventoryAsset } from '../../src/kernel/types/inventoryAsset';

export const inventoryAssetProjection = `(SELECT json_group_array(json_object(
  'assetId', asset_id, 'itemId', item_id, 'kind', kind, 'quantity', quantity,
  'acquiredAt', acquired_at, 'source', source, 'definitionVersion', definition_version, 'enhancement', enhancement
) ORDER BY rowid) FROM inventory_assets WHERE owner_id = p.player_id) AS inventory_assets_json`;

export function assetRowInsert(db: D1Database, owner: string, asset: InventoryAsset, initialize = false) {
  const verb = initialize ? 'INSERT OR IGNORE' : 'INSERT';
  return db
    .prepare(
      `${verb} INTO inventory_assets
    (asset_id, owner_id, item_id, kind, quantity, acquired_at, source, definition_version, enhancement)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      asset.assetId,
      owner,
      asset.itemId,
      asset.kind,
      asset.quantity,
      asset.acquiredAt,
      asset.source,
      asset.definitionVersion,
      asset.enhancement,
    );
}

export function inventoryAssetWrites(db: D1Database, owner: string, before: InventoryAsset[], after: InventoryAsset[]) {
  const old = new Map(before.map((asset) => [asset.assetId, asset]));
  const currentIds = new Set(after.map((asset) => asset.assetId));
  const statements = before
    .filter((asset) => !currentIds.has(asset.assetId))
    .map((asset) =>
      db.prepare('DELETE FROM inventory_assets WHERE owner_id = ? AND asset_id = ?').bind(owner, asset.assetId),
    );
  for (const asset of after) {
    const previous = old.get(asset.assetId);
    if (!previous) statements.push(assetRowInsert(db, owner, asset));
    else if (previous.quantity !== asset.quantity || previous.enhancement !== asset.enhancement) {
      statements.push(
        db
          .prepare('UPDATE inventory_assets SET quantity = ?, enhancement = ? WHERE owner_id = ? AND asset_id = ?')
          .bind(asset.quantity, asset.enhancement, owner, asset.assetId),
      );
    }
  }
  return statements;
}
