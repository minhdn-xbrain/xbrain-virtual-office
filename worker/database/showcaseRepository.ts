import { summarizeShowcase } from '../../src/modules/commerce/domain/collectionShowcase';
import { SHOWCASE_MAX_PROFILES, type ShowcasePreference } from '../../src/kernel/types/showcase';
import type { InventoryAsset } from '../../src/kernel/types/inventoryAsset';
import type { AchievementId } from '../../src/kernel/types/activity';

export async function loadPublicShowcases(db: D1Database) {
  const rows = await db
    .prepare(
      `
    SELECT p.player_id AS playerId, e.display_name AS displayName, json_extract(p.core_json, '$.showcase') AS preference,
      json_extract(a.state_json, '$.unlockedAchievements') AS badges,
      (SELECT json_group_array(json_object('assetId', i.asset_id, 'itemId', i.item_id,
        'kind', i.kind, 'enhancement', i.enhancement))
        FROM json_each(p.core_json, '$.showcase.assetIds') selected
        JOIN inventory_assets i ON i.asset_id = selected.value AND i.owner_id = p.player_id) AS assets
    FROM player_profiles p JOIN employee_accounts e ON e.id = p.player_id
      JOIN achievements a USING (player_id)
    WHERE e.status = 'active' AND json_extract(p.core_json, '$.showcase.visible') = 1
    ORDER BY e.display_name, p.player_id LIMIT ?
  `,
    )
    .bind(SHOWCASE_MAX_PROFILES)
    .all<{ playerId: string; displayName: string; preference: string; badges: string | null; assets: string }>();
  return rows.results.flatMap((row) => {
    const card = summarizeShowcase(
      {
        playerId: row.playerId,
        showcase: JSON.parse(row.preference) as ShowcasePreference,
        unlockedAchievements: JSON.parse(row.badges ?? '[]') as AchievementId[],
        inventoryAssets: JSON.parse(row.assets) as InventoryAsset[],
      },
      row.displayName,
    );
    return card ? [card] : [];
  });
}
