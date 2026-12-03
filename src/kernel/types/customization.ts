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
  updatedAt: number;
}
