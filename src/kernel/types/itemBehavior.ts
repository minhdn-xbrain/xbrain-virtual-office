export const ITEM_BEHAVIOR_TYPES = ['toggle', 'open_close', 'use', 'play', 'display', 'grow', 'animate'] as const;
export type ItemBehaviorType = (typeof ITEM_BEHAVIOR_TYPES)[number];
export type ItemBehaviorValue = boolean | number | string;
export type ItemBehaviorState = Record<string, ItemBehaviorValue>;
export const MAX_ITEM_BEHAVIORS = 8;
export const MAX_ITEM_BEHAVIOR_VALUE = 40;
export const ITEM_BEHAVIOR_ID = /^[a-z][a-z0-9_-]{0,31}$/;

export type ItemBehaviorSchema =
  { kind: 'boolean' } | { kind: 'integer'; min: number; max: number } | { kind: 'choice'; values: readonly string[] };

export interface ItemBehaviorDefinition {
  id: string;
  type: ItemBehaviorType;
  label: string;
  icon: string;
  initialState: ItemBehaviorValue;
  state: ItemBehaviorSchema;
  input?: ItemBehaviorSchema;
  labels?: { active: string; inactive: string };
  requirements?: { ownerOnly?: boolean; activeBehavior?: string };
}

export interface ItemInstanceState {
  /** Public placement identifier. The inventory asset ID remains private. */
  id: string;
  definitionVersion: number;
  version: number;
  behaviors: ItemBehaviorState;
}

export interface ItemBehaviorContext {
  actorId: string;
  ownerId?: string;
  distance: number;
  radius: number;
}

export interface ItemBehaviorRequest {
  instanceId: string;
  behaviorId: string;
  expectedVersion: number;
  input?: ItemBehaviorValue;
}

export type ItemBehaviorResult = { ok: true; instance: ItemInstanceState } | { ok: false; error: string };

export function isItemBehaviorValue(value: unknown): value is ItemBehaviorValue {
  return (
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= 65535) ||
    (typeof value === 'string' && value.length <= MAX_ITEM_BEHAVIOR_VALUE)
  );
}

export function isItemBehaviorState(value: unknown): value is ItemBehaviorState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= MAX_ITEM_BEHAVIORS &&
    entries.every(([key, entry]) => ITEM_BEHAVIOR_ID.test(key) && isItemBehaviorValue(entry))
  );
}

export function isItemInstanceState(value: unknown): value is ItemInstanceState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Partial<ItemInstanceState>;
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    item.id.length <= 128 &&
    typeof item.definitionVersion === 'number' &&
    Number.isSafeInteger(item.definitionVersion) &&
    item.definitionVersion > 0 &&
    typeof item.version === 'number' &&
    Number.isSafeInteger(item.version) &&
    item.version >= 0 &&
    isItemBehaviorState(item.behaviors)
  );
}

export function itemBehaviorLabel(behavior: ItemBehaviorDefinition, value: ItemBehaviorValue | undefined): string {
  return behavior.labels
    ? (value ?? behavior.initialState)
      ? behavior.labels.active
      : behavior.labels.inactive
    : behavior.label;
}
