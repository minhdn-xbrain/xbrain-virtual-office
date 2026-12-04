import type { AchievementId } from './activity';

export const SHOWCASE_MAX_ASSETS = 6;
export const SHOWCASE_MAX_PROFILES = 30;
export interface ShowcasePreference {
  assetIds: string[];
  badgeId: AchievementId | null;
  visible: boolean;
}
export interface ShowcaseCard {
  playerId: string;
  displayName?: string;
  badgeId: AchievementId | null;
  items: { itemId: string; enhancement: number }[];
}
