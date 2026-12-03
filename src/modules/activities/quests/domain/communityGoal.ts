import type { CommunityGoalState } from '../../../../kernel/types/activity';
import { getIsoWeekKey } from '../../../../kernel/types/dateKeys';
import { COMMUNITY_GOAL_BONUS_OC, COMMUNITY_GOAL_DEMO_SEED, COMMUNITY_GOAL_TARGET } from './dailyQuests';

export function createInitialCommunityGoal(
  supportsDemoNPCs: boolean,
  nowMs = Date.now(),
): CommunityGoalState {
  return {
    weekKey: getIsoWeekKey(nowMs),
    titleVi: 'Hoạt động gắn kết văn phòng tuần này',
    currentCount: supportsDemoNPCs ? COMMUNITY_GOAL_DEMO_SEED : 0,
    targetCount: COMMUNITY_GOAL_TARGET,
    bonusOc: COMMUNITY_GOAL_BONUS_OC,
    claimedByPlayer: false,
  };
}
