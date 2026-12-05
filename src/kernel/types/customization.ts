import type { ItemInstanceState } from './itemBehavior';
import type { DeskId, EmployeeId, ItemId } from './actor';
export type DeskSlotId =
  | 'slot_01'
  | 'slot_02'
  | 'slot_03'
  | 'slot_04'
  | 'slot_05'
  | 'slot_06'
  | 'slot_07'
  | 'slot_08';

export interface DeskSlotDefinition {
  id: DeskSlotId;
  labelVi: string;
  /** Local offset relative to desk center (meters), Y is relative to desk top surface (0.75m) */
  localX: number;
  localY: number;
  localZ: number;
  /** Normalized 2D preview coordinates (0..100%) on the Desk Editor schematic */
  uiX: number;
  uiY: number;
}

export interface DeskLayout {
  deskId: DeskId;
  ownerId: EmployeeId;
  ownerName: string;
  version: number;
  slots: Record<DeskSlotId, ItemId | null>;
  slotDefinitionVersions?: Partial<Record<DeskSlotId, number>>;
  showcase?: DeskShowcasePublication;
  showcaseScore?: DeskShowcaseScore;
  slotInstances?: Partial<Record<DeskSlotId, ItemInstanceState>>;
  slotEnhancements?: Partial<Record<DeskSlotId, number>>;
  updatedAt: number;
}

export const MAX_CUSTOMIZATION_PRESETS = 12;
export const MAX_CUSTOMIZATION_NAME = 40;

export interface DeskPreset {
  id: string;
  name: string;
  slots: DeskLayout['slots'];
}

export const AVATAR_COSMETIC_SLOTS = ['shirt', 'glasses', 'headphones'] as const;
export type AvatarCosmeticSlot = typeof AVATAR_COSMETIC_SLOTS[number];
export type AvatarCosmetics = Partial<Record<AvatarCosmeticSlot, ItemId>>;

export interface AvatarLoadout {
  id: string;
  name: string;
  cosmetics: AvatarCosmetics;
}

export type PresetMutation =
  | { action: 'rename'; id: string; name: string }
  | { action: 'delete'; id: string }
  | { action: 'apply'; id: string };

export type DeskPresetRequest = { action: 'save'; name: string } | PresetMutation;
export type AvatarLoadoutRequest = { action: 'save'; name: string } | PresetMutation;

export function legacyPlacementId(layout: DeskLayout, slot: DeskSlotId): string {
  return `placed:${layout.deskId}:${slot}:${layout.slots[slot]}`;
}

export const DESK_SHOWCASE_THEMES = ['cozy', 'tech', 'green', 'retro', 'seasonal', 'minimal'] as const;
export type DeskShowcaseTheme = typeof DESK_SHOWCASE_THEMES[number];
export const MAX_SHOWCASE_TITLE = 48;
export const MAX_SHOWCASE_VOTES = 50;

export interface DeskShowcaseSettings {
  title: string;
  theme: DeskShowcaseTheme;
}
export interface DeskShowcasePublication extends DeskShowcaseSettings {
  publishedAt: number;
}
export interface DeskShowcaseScore {
  weekKey: string;
  weekly: number;
  total: number;
}
export interface DeskShowcaseVotes {
  weekKey: string;
  deskIds: DeskId[];
}
