import type { WorldEntity } from '../../../shared/multiplayer/types/world';
import type { DeskLayout } from '../types/customization';
import type { ItemBehaviorRequest } from '../types/itemBehavior';

export interface LocalWorldItemsPort {
  loadWorldFixtures(actorId: string): Promise<WorldEntity[]>;
  interactWithItem(
    actorId: string,
    position: { x: number; z: number },
    key: string,
    action: ItemBehaviorRequest,
  ): Promise<{ ok: boolean; error?: string; layout?: DeskLayout; fixture?: WorldEntity; revision?: number }>;
}
