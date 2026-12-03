import type { OfficeTransaction } from '../kernel/contracts/OfficeTransaction';
import { DomainEventBus } from '../kernel/events/DomainEventBus';
import { trackAchievements } from '../modules/activities/achievements';
import { trackQuestProgress } from '../modules/activities/quests';

export function createOfficeEventBus(transaction: Pick<OfficeTransaction, 'profile' | 'world'>): DomainEventBus {
  const events = new DomainEventBus();
  trackQuestProgress(events, transaction);
  trackAchievements(events, transaction);
  return events;
}
