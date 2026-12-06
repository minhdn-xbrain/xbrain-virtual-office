import type { PlayerProfileState } from '../../../kernel/ports/officeSave';
import { SHOWCASE_MAX_ASSETS, SHOWCASE_MAX_PROFILES, type ShowcaseCard } from '../../../kernel/types/showcase';

type Subject = Pick<PlayerProfileState, 'playerId' | 'inventoryAssets' | 'unlockedAchievements' | 'showcase'>;

export function summarizeShowcase(profile: Subject, displayName?: string): ShowcaseCard | null {
  const preference = profile.showcase;
  if (!preference?.visible || profile.playerId.startsWith('guest:')) return null;
  const assets = new Map((profile.inventoryAssets ?? []).map((asset) => [asset.assetId, asset]));
  const items = preference.assetIds.slice(0, SHOWCASE_MAX_ASSETS).flatMap((id) => {
    const asset = assets.get(id);
    return asset && asset.kind !== 'legacy' ? [{ itemId: asset.itemId, enhancement: asset.enhancement }] : [];
  });
  const badgeId =
    preference.badgeId && profile.unlockedAchievements.includes(preference.badgeId) ? preference.badgeId : null;
  return items.length || badgeId
    ? { playerId: profile.playerId, ...(displayName ? { displayName } : {}), items, badgeId }
    : null;
}

export function localShowcases(profiles: readonly Subject[]): ShowcaseCard[] {
  return profiles
    .flatMap((profile) => {
      const card = summarizeShowcase(profile);
      return card ? [card] : [];
    })
    .slice(0, SHOWCASE_MAX_PROFILES);
}
