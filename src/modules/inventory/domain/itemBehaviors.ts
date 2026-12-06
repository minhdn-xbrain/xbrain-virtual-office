import type {
  ItemBehaviorDefinition,
  ItemBehaviorSchema,
  ItemBehaviorType,
  ItemBehaviorValue,
} from '../../../kernel/types/itemBehavior';

type Transition = (
  behavior: ItemBehaviorDefinition,
  current: ItemBehaviorValue,
  input?: ItemBehaviorValue,
) => ItemBehaviorValue | undefined;

function matches(schema: ItemBehaviorSchema, value: ItemBehaviorValue | undefined): boolean {
  switch (schema.kind) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value) && value >= schema.min && value <= schema.max;
    case 'choice':
      return typeof value === 'string' && schema.values.includes(value);
  }
}

const toggle: Transition = (_behavior, current) => (typeof current === 'boolean' ? !current : undefined);
const advance: Transition = ({ state }, current) =>
  state.kind === 'integer' && typeof current === 'number' ? Math.min(state.max, current + 1) : undefined;

const transitions: Record<ItemBehaviorType, Transition> = {
  toggle,
  open_close: toggle,
  use: advance,
  play: toggle,
  display: (_behavior, current, input) => input ?? current,
  grow: advance,
  animate: toggle,
};

export function createBehaviorRegistry(byId: Readonly<Partial<Record<string, Transition>>> = {}) {
  return {
    transition(behavior: ItemBehaviorDefinition, current: ItemBehaviorValue, input?: ItemBehaviorValue) {
      if (!matches(behavior.state, current) || (behavior.input ? !matches(behavior.input, input) : input !== undefined))
        return undefined;
      const handler = Object.hasOwn(byId, behavior.id) ? byId[behavior.id] : transitions[behavior.type];
      const next = handler?.(behavior, current, input);
      return matches(behavior.state, next) ? next : undefined;
    },
  };
}

export const POWER_BEHAVIOR = {
  id: 'power',
  type: 'toggle',
  label: 'Nguồn',
  icon: '⏻',
  initialState: false,
  state: { kind: 'boolean' },
  labels: { active: 'Tắt đèn bàn', inactive: 'Bật đèn bàn' },
} satisfies ItemBehaviorDefinition;
