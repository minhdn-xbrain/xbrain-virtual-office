import type { DailyQuestId, SeasonalEventId } from '../../../../kernel/types/activity';

export interface DailyQuestDefinition {
  id: DailyQuestId;
  titleVi: string;
  descriptionVi: string;
  target: number;
  rewardOc: number;
}

export interface SeasonalEventDefinition {
  id: SeasonalEventId;
  nameVi: string;
  descriptionVi: string;
  accentColor: string;
  bannerTextVi: string;
}
