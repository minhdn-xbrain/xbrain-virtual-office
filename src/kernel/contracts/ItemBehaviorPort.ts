import type { ItemDefinition } from '../types/inventoryAsset';
import type {
  ItemBehaviorContext,
  ItemBehaviorRequest,
  ItemBehaviorResult,
  ItemInstanceState,
} from '../types/itemBehavior';

export interface ItemBehaviorPort {
  initialize(id: string, item: ItemDefinition): ItemInstanceState;
  execute(
    item: ItemDefinition,
    instance: ItemInstanceState,
    request: ItemBehaviorRequest,
    context: ItemBehaviorContext,
  ): ItemBehaviorResult;
}
