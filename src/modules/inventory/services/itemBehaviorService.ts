import type { ItemBehaviorPort } from '../../../kernel/contracts/ItemBehaviorPort';
import { createBehaviorRegistry } from '../domain/itemBehaviors';

export function createItemBehaviorService(registry = createBehaviorRegistry()): ItemBehaviorPort {
  return {
    initialize(id, item) {
      return {
        id,
        definitionVersion: item.definitionVersion,
        version: 0,
        behaviors: Object.fromEntries((item.behaviors ?? []).map((behavior) => [behavior.id, behavior.initialState])),
      };
    },
    execute(item, instance, request, context) {
      if (
        instance.id !== request.instanceId ||
        instance.version !== request.expectedVersion ||
        instance.definitionVersion !== item.definitionVersion
      )
        return { ok: false, error: 'ITEM_STATE_CHANGED' };
      if (context.distance > context.radius) return { ok: false, error: 'OUT_OF_REACH' };
      const behavior = item.behaviors?.find((entry) => entry.id === request.behaviorId);
      if (!behavior) return { ok: false, error: 'ITEM_BEHAVIOR_UNAVAILABLE' };
      if ((context.ownerId !== undefined || behavior.requirements?.ownerOnly) && context.ownerId !== context.actorId) {
        return { ok: false, error: 'ITEM_NOT_OWNED' };
      }
      const dependency = behavior.requirements?.activeBehavior;
      if (dependency && instance.behaviors[dependency] !== true)
        return { ok: false, error: 'ITEM_BEHAVIOR_UNAVAILABLE' };
      const current = instance.behaviors[behavior.id] ?? behavior.initialState;
      const next = registry.transition(behavior, current, request.input);
      if (next === undefined) return { ok: false, error: 'ITEM_INPUT_INVALID' };
      return {
        ok: true,
        instance: {
          ...instance,
          version: instance.version + 1,
          behaviors: { ...instance.behaviors, [behavior.id]: next },
        },
      };
    },
  };
}

export const itemBehaviorService = createItemBehaviorService();
