import type { OfficeTransaction } from '../kernel/contracts/OfficeTransaction';
import { appendOfficeMoment } from '../../shared/world/officeMoments';
import { DomainEventBus } from '../kernel/events/DomainEventBus';
import { trackAchievements } from '../modules/activities/achievements';
import { trackQuestProgress } from '../modules/activities/quests';

export function createOfficeEventBus(transaction: Pick<OfficeTransaction, 'profile' | 'world'>): DomainEventBus {
  const events = new DomainEventBus();
  trackQuestProgress(events, transaction);
  trackAchievements(events, transaction);
  events.subscribe('customization.deskPublished', ({ occurredAt }) => {
    transaction.world = appendOfficeMoment(transaction.world, 'desk-published', occurredAt);
  });
  events.subscribe('customization.showcaseMilestone', ({ occurredAt }) => {
    transaction.world = appendOfficeMoment(transaction.world, 'desk-milestone', occurredAt);
  });
  events.subscribe('commerce.collectionCompleted', ({ occurredAt, seasonal }) => {
    transaction.world = appendOfficeMoment(
      transaction.world,
      seasonal ? 'seasonal-completed' : 'collection-completed',
      occurredAt,
    );
  });
  events.subscribe('social.giftSent', ({ occurredAt, recipientId }) => {
    if (!recipientId.startsWith('npc') && !recipientId.startsWith('guest:')) {
      transaction.world = appendOfficeMoment(transaction.world, 'gift-received', occurredAt);
    }
  });
  return events;
}
