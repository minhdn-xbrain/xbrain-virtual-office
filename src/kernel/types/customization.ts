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
