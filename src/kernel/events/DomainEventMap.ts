import type { ActivityKind } from '../types/activity';
import type { DeskId, EmployeeId, ItemId } from '../types/actor';

interface ActorEvent {
  actorId: EmployeeId;
  occurredAt: number;
}

export interface DomainEventMap {
  'commerce.itemPurchased': ActorEvent & { itemId: ItemId; quantity: number };
  'minigame.completed': ActorEvent & { won: boolean };
  'social.giftSent': ActorEvent & { itemId: ItemId; recipientId: EmployeeId };
  'customization.deskClaimed': ActorEvent & { deskId: DeskId };
  'customization.deskUpdated': ActorEvent & { deskId: DeskId; placedCount: number };
  'customization.deskPublished': ActorEvent & { deskId: DeskId };
  'customization.showcaseMilestone': ActorEvent & { deskId: DeskId };
  'commerce.collectionCompleted': ActorEvent & { collectionId: string; seasonal: boolean };
  'inventory.petEquipped': ActorEvent & { petId: ItemId | null };
  'quests.hiddenObjectCollected': ActorEvent & { objectId: string };
  'quests.questClaimed': ActorEvent;
  'office.activityRecorded': ActorEvent & { kind: ActivityKind };
}
