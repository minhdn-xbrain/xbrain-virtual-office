import type { PlayerProfileState } from '../../../kernel/ports/officeSave';
import {
  AVATAR_COSMETIC_SLOTS,
  type AvatarCosmetics,
  type AvatarCosmeticSlot,
} from '../../../kernel/types/customization';
import type { CatalogItem } from '../../../kernel/types/inventory';

type CatalogLookup = (id: string) => CatalogItem | undefined;

export function avatarCosmeticItemMatches(item: CatalogItem | undefined, slot: AvatarCosmeticSlot) {
  const style = item?.avatarStylePayload;
  if (slot === 'shirt') return Boolean(style?.clothingColorId);
  if (slot === 'glasses') return style?.unlockGlasses === true;
  return style?.unlockHeadphones === true;
}

export function ownedAvatarCosmetics(
  profile: Pick<PlayerProfileState, 'inventory' | 'avatarCosmetics'>,
  catalog: CatalogLookup,
): AvatarCosmetics {
  const cosmetics: AvatarCosmetics = {};
  for (const slot of AVATAR_COSMETIC_SLOTS) {
    const id = profile.avatarCosmetics?.[slot];
    if (
      id &&
      profile.inventory.some((entry) => entry.itemId === id && entry.quantity > 0) &&
      avatarCosmeticItemMatches(catalog(id), slot)
    ) {
      cosmetics[slot] = id;
    }
  }
  return cosmetics;
}

export function avatarCosmeticAppearance(cosmetics: AvatarCosmetics, catalog: CatalogLookup) {
  const clothingColorId = cosmetics.shirt ? catalog(cosmetics.shirt)?.avatarStylePayload?.clothingColorId : undefined;
  return {
    ...(clothingColorId ? { clothingColorId } : {}),
    ...(cosmetics.glasses ? { hasGlasses: true } : {}),
    ...(cosmetics.headphones ? { hasHeadphones: true } : {}),
  };
}

export function equippedAvatarAppearance(profile: PlayerProfileState, catalog: CatalogLookup) {
  return avatarCosmeticAppearance(ownedAvatarCosmetics(profile, catalog), catalog);
}
