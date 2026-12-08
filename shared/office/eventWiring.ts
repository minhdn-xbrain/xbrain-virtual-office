import type { OfficeTransaction } from '../../src/kernel/contracts/OfficeTransaction';
import { appendOfficeMoment } from '../world/officeMoments';
import { DomainEventBus } from '../../src/kernel/events/DomainEventBus';
import { trackAchievements } from '../../src/modules/activities/achievements/services/trackProgress';
import { trackQuestProgress } from '../../src/modules/activities/quests/services/trackProgress';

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
