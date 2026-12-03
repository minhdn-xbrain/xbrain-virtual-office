import type { AchievementId } from '../../../../kernel/types/activity';

export interface AchievementDefinition {
  id: AchievementId;
  titleVi: string;
  descriptionVi: string;
  badgeLabelVi: string;
  badgeColor: string;
  target: number;
  rewardOc: number;
}
