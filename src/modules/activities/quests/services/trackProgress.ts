import type { OfficeTransaction } from '../../../../kernel/contracts/OfficeTransaction';
import type { DomainEventBus } from '../../../../kernel/events/DomainEventBus';
import type { DailyQuestId } from '../../../../kernel/types/activity';
import { incrementDailyQuestProgress } from '../domain/dailyQuests';

export function trackQuestProgress(events: DomainEventBus, tx: Pick<OfficeTransaction, 'profile' | 'world'>): void {
  const advance = (questId: DailyQuestId) => {
    const profile = tx.profile;
    tx.profile = { ...profile, quests: incrementDailyQuestProgress(profile.quests, questId) };
  };

  const contribute = (count: number) => {
    const goal = tx.world.communityGoal;
    tx.world = {
      ...tx.world,
      communityGoal: { ...goal, currentCount: Math.min(goal.targetCount, goal.currentCount + count) },
    };
  };

  events.subscribe('minigame.completed', () => {
    advance('quest_arcade_play');
    contribute(1);
  });
  events.subscribe('social.giftSent', () => {
    advance('quest_friendly_colleague');
    contribute(2);
  });
  events.subscribe('customization.deskClaimed', () => advance('quest_desk_decor'));
  events.subscribe('customization.deskUpdated', () => {
    advance('quest_desk_decor');
    contribute(1);
  });
  events.subscribe('quests.hiddenObjectCollected', () => {
    advance('quest_office_detective');
    contribute(1);
  });
  events.subscribe('quests.questClaimed', () => contribute(2));
  events.subscribe('office.activityRecorded', ({ kind }) => {
    if (kind === 'morning_start') advance('quest_morning_start');
    if (kind === 'friendly') advance('quest_friendly_colleague');
  });
}
