import type { DeskLayout, DeskSlotId } from './customization';
import type { VoxelBoxSpecData } from './voxel';

export type DeskVariantId =
  | 'minimal'
  | 'tech'
  | 'creative'
  | 'green'
  | 'cozy'
  | 'executive';

export interface DeskVariantStyleMeta {
  id: DeskVariantId;
  labelVi: string;
  matColor: string;
  matTrimColor: string;
  screenTheme: 'code' | 'charts' | 'dashboard' | 'design' | 'docs' | 'exec';
}

export interface DefaultDeskPropPiece {
  /** Stable identifier suffix for LOD hashing */
  pieceKey: string;
  /** Detail level: 'standard' stays visible longer; 'micro' hides when microDetailsVisible=false */
  detailTier: 'standard' | 'micro';
  /** My Desk 8-slot IDs that conflict with this default prop if occupied */
  conflictSlots: readonly DeskSlotId[];
  /** Whether this piece conflicts with a desk lamp mounted at the corner of the desk */
  conflictsWithLamp?: boolean;
  /** Whether this piece conflicts with an interactive laptop/coffee snap-slot on this desk */
  conflictsWithSnapSlot?: 'center' | 'right' | 'any';
  /** Local voxel boxes relative to desk center (X, Y above DESK_SURFACE_Y, Z) */
  boxes: readonly VoxelBoxSpecData[];
  /** Optional warm emissive box for cozy/minimal desk lamp accent */
  emissiveBoxes?: readonly VoxelBoxSpecData[];
}

export interface DeskConflictContext {
  /** My Desk layout for this specific desk, if claimed */
  deskLayout?: DeskLayout | null;
  /** Whether an interactive desk lamp sits on this desk */
  hasDeskLamp?: boolean;
  /** Whether a laptop/coffee snap-slot occupies the center of this desk */
  hasCenterSnapSlotItem?: boolean;
  /** Whether a laptop/coffee snap-slot occupies the right side of this desk */
  hasRightSnapSlotItem?: boolean;
}
