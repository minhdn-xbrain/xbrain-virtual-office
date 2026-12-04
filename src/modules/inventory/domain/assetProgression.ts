import type { ItemRank } from '../../../kernel/types/itemRank';
import { ITEM_RANK_METADATA } from '../../../kernel/types/itemRank';

export const POLISHING_MATERIAL_ID = 'material-polishing-kit';
export const MAX_ENHANCEMENT_LEVEL = 10;
export function upgradeCost(level: number) {
  if (!Number.isSafeInteger(level) || level < 0 || level >= MAX_ENHANCEMENT_LEVEL) return null;
  return { material: level + 1, coins: 20 * (level + 1) };
}
export function recycleYield(rank: ItemRank) {
  return ITEM_RANK_METADATA[rank].order >= ITEM_RANK_METADATA.A.order ? 2 : 1;
}
