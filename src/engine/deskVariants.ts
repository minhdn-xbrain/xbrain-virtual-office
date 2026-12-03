import type { DeskUnit } from '../types/game';
import type { DeskLayout, DeskSlotId, VoxelBoxSpecData } from '../types/v2';
import { CORPORATE_COZY_PALETTE, hashStringDeterministic } from './palette';

export type DeskVariantId =
  | 'minimal'
  | 'tech'
  | 'creative'
  | 'green'
  | 'cozy'
  | 'executive';

export const ALL_DESK_VARIANTS: readonly DeskVariantId[] = [
  'minimal',
  'tech',
  'creative',
  'green',
  'cozy',
  'executive',
] as const;

export interface DeskVariantStyleMeta {
  id: DeskVariantId;
  labelVi: string;
  matColor: string;
  matTrimColor: string;
  screenTheme: 'code' | 'charts' | 'dashboard' | 'design' | 'docs' | 'exec';
}

export const DESK_VARIANT_META: Record<DeskVariantId, DeskVariantStyleMeta> = {
  minimal: {
    id: 'minimal',
    labelVi: 'Tối giản',
    matColor: '#D6CFC2',
    matTrimColor: '#B8AD9E',
    screenTheme: 'docs',
  },
  tech: {
    id: 'tech',
    labelVi: 'Công nghệ',
    matColor: '#2E3440',
    matTrimColor: '#DF7138',
    screenTheme: 'code',
  },
  creative: {
    id: 'creative',
    labelVi: 'Sáng tạo',
    matColor: '#E5CFC0',
    matTrimColor: '#EC8A55',
    screenTheme: 'design',
  },
  green: {
    id: 'green',
    labelVi: 'Xanh mát',
    matColor: '#5B6E5C',
    matTrimColor: '#8CA38A',
    screenTheme: 'dashboard',
  },
  cozy: {
    id: 'cozy',
    labelVi: 'Ấm cúng',
    matColor: '#8C6E58',
    matTrimColor: '#D8BB8E',
    screenTheme: 'docs',
  },
  executive: {
    id: 'executive',
    labelVi: 'Điều hành',
    matColor: '#252930',
    matTrimColor: '#B8C0C8',
    screenTheme: 'exec',
  },
};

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

function b(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: string,
  rotY?: number,
): VoxelBoxSpecData {
  return rotY !== undefined
    ? { pos: [x, y, z], scale: [sx, sy, sz], rotY, color }
    : { pos: [x, y, z], scale: [sx, sy, sz], color };
}

/**
 * Pure local prop recipes for the 6 cohesive Corporate Cozy desk variants.
 * Every box sits cleanly inside the 1.25m × 0.75m A02 desk top (|x| <= 0.56, |z| <= 0.31)
 * and respects existing monitor/keyboard center zone and My Desk 8-slot coordinates.
 */
const VARIANT_PIECES: Record<DeskVariantId, readonly DefaultDeskPropPiece[]> = {
  minimal: [
    {
      pieceKey: 'slim-lamp',
      detailTier: 'standard',
      conflictSlots: ['slot_01', 'slot_02'],
      conflictsWithLamp: true,
      boxes: [
        b(-0.46, 0.012, -0.22, 0.11, 0.024, 0.11, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal),
        b(-0.46, 0.135, -0.24, 0.022, 0.23, 0.022, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver),
        b(-0.43, 0.255, -0.2, 0.1, 0.024, 0.06, CORPORATE_COZY_PALETTE.wallsAndMetals.offWhite),
      ],
      emissiveBoxes: [b(-0.43, 0.238, -0.2, 0.075, 0.012, 0.04, '#FFF2D6')],
    },
    {
      pieceKey: 'single-notebook',
      detailTier: 'standard',
      conflictSlots: ['slot_06', 'slot_08'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.42, 0.014, 0.14, 0.15, 0.024, 0.2, CORPORATE_COZY_PALETTE.warmOak.darkTrim, 0.12),
        b(0.42, 0.014, 0.14, 0.135, 0.018, 0.185, '#F5F2EB', 0.12),
        b(0.49, 0.028, 0.12, 0.016, 0.016, 0.15, CORPORATE_COZY_PALETTE.brandOrange.base, 0.12),
      ],
    },
  ],

  tech: [
    {
      pieceKey: 'cable-hub',
      detailTier: 'micro',
      conflictSlots: ['slot_02', 'slot_03'],
      conflictsWithSnapSlot: 'center',
      boxes: [
        b(-0.26, 0.016, -0.25, 0.15, 0.032, 0.07, CORPORATE_COZY_PALETTE.industrialCeiling.charcoal),
        b(-0.22, 0.034, -0.25, 0.018, 0.01, 0.018, CORPORATE_COZY_PALETTE.screens.ledGreen),
        b(-0.26, 0.034, -0.25, 0.018, 0.01, 0.018, CORPORATE_COZY_PALETTE.screens.codeAccentA),
      ],
    },
    {
      pieceKey: 'tech-mug-gadget',
      detailTier: 'standard',
      conflictSlots: ['slot_04', 'slot_06'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        // Dark matte mug
        b(0.45, 0.048, -0.02, 0.082, 0.095, 0.082, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal),
        b(0.45, 0.096, -0.02, 0.064, 0.01, 0.064, '#4A2C18'),
        b(0.496, 0.048, -0.02, 0.024, 0.052, 0.02, CORPORATE_COZY_PALETTE.brandOrange.base),
        // Mini USB audio DAC / gadget dock
        b(0.44, 0.024, -0.22, 0.12, 0.048, 0.085, '#252A32'),
        b(0.47, 0.052, -0.22, 0.032, 0.016, 0.032, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver),
      ],
    },
  ],

  creative: [
    {
      pieceKey: 'pen-cup-swatches',
      detailTier: 'standard',
      conflictSlots: ['slot_01', 'slot_05'],
      conflictsWithLamp: true,
      boxes: [
        // Ceramic pen cup + colorful markers
        b(-0.46, 0.048, -0.18, 0.082, 0.096, 0.082, CORPORATE_COZY_PALETTE.botanical.ceramicPot),
        b(-0.475, 0.11, -0.19, 0.018, 0.06, 0.018, CORPORATE_COZY_PALETTE.brandOrange.base),
        b(-0.445, 0.115, -0.17, 0.018, 0.07, 0.018, '#3B82F6'),
        b(-0.46, 0.105, -0.16, 0.018, 0.05, 0.018, '#F59E0B'),
        // Pantone swatch fan
        b(-0.46, 0.014, 0.06, 0.1, 0.016, 0.14, CORPORATE_COZY_PALETTE.brandOrange.highlight, 0.25),
        b(-0.44, 0.026, 0.07, 0.1, 0.014, 0.13, '#FDE68A', 0.45),
      ],
    },
    {
      pieceKey: 'sketchbook-stack',
      detailTier: 'standard',
      conflictSlots: ['slot_06', 'slot_08'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.43, 0.018, 0.13, 0.17, 0.034, 0.21, '#3B5B82', -0.08),
        b(0.425, 0.048, 0.125, 0.155, 0.028, 0.195, CORPORATE_COZY_PALETTE.brandOrange.mid, 0.08),
      ],
    },
  ],

  green: [
    {
      pieceKey: 'mini-succulent',
      detailTier: 'standard',
      conflictSlots: ['slot_01', 'slot_05'],
      conflictsWithLamp: true,
      boxes: [
        // Terracotta pot + soil
        b(-0.46, 0.042, -0.2, 0.105, 0.084, 0.105, CORPORATE_COZY_PALETTE.botanical.terracottaPot),
        b(-0.46, 0.086, -0.2, 0.088, 0.012, 0.088, CORPORATE_COZY_PALETTE.botanical.soil),
        // Layered succulent rosette
        b(-0.46, 0.118, -0.2, 0.095, 0.05, 0.095, CORPORATE_COZY_PALETTE.botanical.baseLeaf),
        b(-0.46, 0.152, -0.2, 0.065, 0.042, 0.065, CORPORATE_COZY_PALETTE.botanical.midLeaf, 0.4),
        b(-0.46, 0.18, -0.2, 0.036, 0.028, 0.036, CORPORATE_COZY_PALETTE.botanical.highlightLeaf),
      ],
    },
    {
      pieceKey: 'bamboo-coaster-cup',
      detailTier: 'micro',
      conflictSlots: ['slot_04', 'slot_06'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.46, 0.009, 0.02, 0.1, 0.014, 0.1, CORPORATE_COZY_PALETTE.warmOak.grain),
        b(0.46, 0.055, 0.02, 0.074, 0.082, 0.074, CORPORATE_COZY_PALETTE.botanical.ceramicPot),
        b(0.46, 0.096, 0.02, 0.056, 0.01, 0.056, '#47824E'),
      ],
    },
  ],

  cozy: [
    {
      pieceKey: 'warm-mini-lamp',
      detailTier: 'standard',
      conflictSlots: ['slot_04', 'slot_03'],
      conflictsWithLamp: true,
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.44, 0.02, -0.22, 0.1, 0.04, 0.1, CORPORATE_COZY_PALETTE.warmOak.darkTrim),
        b(0.44, 0.09, -0.22, 0.035, 0.11, 0.035, CORPORATE_COZY_PALETTE.warmOak.grain),
        b(0.44, 0.175, -0.22, 0.13, 0.095, 0.13, '#F6DFC0'),
      ],
      emissiveBoxes: [b(0.44, 0.132, -0.22, 0.105, 0.016, 0.105, '#FFD89B')],
    },
    {
      pieceKey: 'cozy-mug-and-frame',
      detailTier: 'standard',
      conflictSlots: ['slot_01', 'slot_05', 'slot_07'],
      boxes: [
        // Warm mug
        b(-0.45, 0.046, 0.12, 0.082, 0.092, 0.082, CORPORATE_COZY_PALETTE.brandOrange.highlight),
        b(-0.45, 0.092, 0.12, 0.064, 0.01, 0.064, '#59341D'),
        // Small framed note/photo
        b(-0.46, 0.072, -0.18, 0.11, 0.14, 0.024, CORPORATE_COZY_PALETTE.warmOak.darkTrim, 0.25),
        b(-0.455, 0.072, -0.168, 0.082, 0.105, 0.01, '#FAF7F0', 0.25),
      ],
    },
  ],

  executive: [
    {
      pieceKey: 'sleek-organizer',
      detailTier: 'standard',
      conflictSlots: ['slot_01', 'slot_02'],
      conflictsWithLamp: true,
      boxes: [
        b(-0.44, 0.025, -0.2, 0.17, 0.05, 0.12, CORPORATE_COZY_PALETTE.industrialCeiling.base),
        b(-0.44, 0.054, -0.2, 0.175, 0.01, 0.125, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver),
        b(-0.44, 0.07, -0.21, 0.13, 0.024, 0.09, CORPORATE_COZY_PALETTE.wallsAndMetals.offWhite),
      ],
    },
    {
      pieceKey: 'metallic-card-tray',
      detailTier: 'micro',
      conflictSlots: ['slot_06', 'slot_08'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.45, 0.016, 0.08, 0.12, 0.032, 0.15, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal),
        b(0.45, 0.036, 0.08, 0.124, 0.008, 0.154, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver),
      ],
    },
  ],
};

/**
 * Deterministic balanced assignment of the 6 Corporate Cozy desk variants across all A02 desks.
 * Guarantees:
 * - Same desk ID ALWAYS maps to the exact same variant (zero Math.random()).
 * - All 6 variants are evenly represented across the 50 existing A02 desks (8–9 desks per variant).
 */
export function getDeskVariantForId(deskId: string): DeskVariantId {
  // Parse standard A02 desk ID: desk-p{pod}-{n|s}-{col}
  const match = /^desk-p(\d+)-([ns])-(\d+)$/.exec(deskId);
  if (match) {
    const pod = Number(match[1]) - 1; // 0..4
    const side = match[2] === 'n' ? 0 : 1; // 0..1
    const col = Number(match[3]); // 0..4
    const sequentialIndex = pod * 10 + side * 5 + col; // 0..49
    // Permute deterministically so neighboring desks in the same pod show varied styles
    const mixedIndex = (sequentialIndex * 5 + pod * 2 + side * 3) % ALL_DESK_VARIANTS.length;
    return ALL_DESK_VARIANTS[mixedIndex];
  }

  // Executive desk in A05 defaults to 'executive'
  if (deskId.includes('exec')) {
    return 'executive';
  }

  const hashIdx = hashStringDeterministic(deskId) % ALL_DESK_VARIANTS.length;
  return ALL_DESK_VARIANTS[hashIdx];
}

/**
 * Builds the deterministic variant map for a list of desks.
 */
export function buildDeskVariantMap(desks: readonly DeskUnit[]): Record<string, DeskVariantId> {
  const result: Record<string, DeskVariantId> = {};
  for (const desk of desks) {
    result[desk.id] = getDeskVariantForId(desk.id);
  }
  return result;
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

/**
 * Resolves which default decorative props should render on a desk while STRICTLY
 * respecting My Desk 8-slot ownership, interactive desk lamps, and laptop/coffee snap-slots.
 * Hides ONLY the conflicting default pieces; keeps all non-conflicting pieces visible.
 */
export function resolveVisibleDefaultDeskProps(
  deskId: string,
  context: DeskConflictContext = {},
): readonly DefaultDeskPropPiece[] {
  const variant = getDeskVariantForId(deskId);
  const pieces = VARIANT_PIECES[variant];
  const slots = context.deskLayout?.slots;

  const visible: DefaultDeskPropPiece[] = [];
  for (const piece of pieces) {
    // 1. Check My Desk 8-slot conflicts
    if (slots) {
      let slotConflict = false;
      for (const slotId of piece.conflictSlots) {
        if (slots[slotId]) {
          slotConflict = true;
          break;
        }
      }
      if (slotConflict) continue;
    }

    // 2. Check existing interactive desk lamp conflict
    if (piece.conflictsWithLamp && context.hasDeskLamp) {
      continue;
    }

    // 3. Check existing pickupable laptop / coffee snap-slot conflict
    if (piece.conflictsWithSnapSlot === 'center' && context.hasCenterSnapSlotItem) {
      continue;
    }
    if (piece.conflictsWithSnapSlot === 'right' && context.hasRightSnapSlotItem) {
      continue;
    }
    if (
      piece.conflictsWithSnapSlot === 'any' &&
      (context.hasCenterSnapSlotItem || context.hasRightSnapSlotItem)
    ) {
      continue;
    }

    visible.push(piece);
  }

  return visible;
}

/**
 * Returns the desk mat spec for a desk variant (flat non-blocking 0.008m mat beneath keyboard/mouse).
 * Hidden if an interactive laptop occupies the center snap-slot.
 */
export function getDeskMatSpecForVariant(
  variant: DeskVariantId,
  hasCenterSnapSlotItem = false,
): VoxelBoxSpecData[] {
  if (hasCenterSnapSlotItem) return [];
  const meta = DESK_VARIANT_META[variant];
  return [
    // Main soft voxel desk pad
    b(0.02, 0.005, 0.1, 0.64, 0.008, 0.28, meta.matColor),
    // Subtle front stitched/accent trim bar
    b(0.02, 0.007, 0.232, 0.62, 0.006, 0.016, meta.matTrimColor),
  ];
}
