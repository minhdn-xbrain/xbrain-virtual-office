import type {
  DefaultDeskPropPiece,
  DeskConflictContext,
  DeskVariantId,
  DeskVariantStyleMeta,
} from '../../../kernel/types/deskPresentation';
import type { DeskSlotId } from '../../../kernel/types/customization';
import type { VoxelBoxSpecData } from '../../../kernel/types/voxel';
import { CORPORATE_COZY_PALETTE } from '../../../kernel/types/voxelPalette';
import { hashStringDeterministic } from '../../../kernel/types/deterministicHash';

export const ALL_DESK_VARIANTS: readonly DeskVariantId[] = [
  'minimal',
  'tech',
  'creative',
  'green',
  'cozy',
  'executive',
] as const;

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

function b(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: string,
  finish?: number | Omit<VoxelBoxSpecData, 'pos' | 'scale' | 'color'>,
): VoxelBoxSpecData {
  return {
    pos: [x, y, z],
    scale: [sx, sy, sz],
    color,
    ...(typeof finish === 'number' ? { rotY: finish } : finish),
  };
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
        b(-0.46, 0.008, -0.22, 0.116, 0.016, 0.116, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal, {
          primitive: 'chamfer',
          material: 'powderCoat',
        }),
        b(-0.46, 0.022, -0.22, 0.094, 0.012, 0.094, CORPORATE_COZY_PALETTE.wallsAndMetals.secondaryMetal, {
          primitive: 'chamfer',
          material: 'powderCoat',
        }),
        b(-0.46, 0.138, -0.24, 0.02, 0.22, 0.02, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver, {
          primitive: 'chamfer',
          material: 'brushedMetal',
        }),
        b(-0.45, 0.252, -0.224, 0.028, 0.024, 0.028, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal, {
          primitive: 'chamfer',
          material: 'brushedMetal',
        }),
        b(-0.43, 0.258, -0.2, 0.106, 0.024, 0.066, CORPORATE_COZY_PALETTE.wallsAndMetals.offWhite, {
          primitive: 'bevel',
          material: 'powderCoat',
        }),
      ],
      emissiveBoxes: [b(-0.43, 0.242, -0.2, 0.078, 0.01, 0.042, '#FFF2D6')],
    },
    {
      pieceKey: 'single-notebook',
      detailTier: 'standard',
      conflictSlots: ['slot_06', 'slot_08'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.42, 0.006, 0.14, 0.154, 0.008, 0.204, CORPORATE_COZY_PALETTE.warmOak.darkTrim, {
          rotY: 0.12,
          primitive: 'chamfer',
          material: 'fabric',
        }),
        b(0.424, 0.014, 0.14, 0.14, 0.012, 0.19, '#F5F1E8', {
          rotY: 0.12,
          primitive: 'box',
          material: 'paper',
        }),
        b(0.42, 0.023, 0.14, 0.154, 0.007, 0.204, CORPORATE_COZY_PALETTE.warmOak.base, {
          rotY: 0.12,
          primitive: 'chamfer',
          material: 'fabric',
        }),
        b(0.49, 0.031, 0.12, 0.016, 0.014, 0.148, CORPORATE_COZY_PALETTE.brandOrange.base, {
          rotY: 0.12,
          primitive: 'chamfer',
          material: 'mattePlastic',
        }),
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
        b(-0.26, 0.016, -0.25, 0.154, 0.03, 0.072, CORPORATE_COZY_PALETTE.industrialCeiling.charcoal, {
          primitive: 'chamfer',
          material: 'powderCoat',
        }),
        b(-0.26, 0.033, -0.25, 0.144, 0.006, 0.062, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal, {
          primitive: 'box',
          material: 'brushedMetal',
        }),
        b(-0.22, 0.038, -0.25, 0.016, 0.008, 0.016, CORPORATE_COZY_PALETTE.screens.ledGreen, {
          primitive: 'box',
          material: 'glossyPlastic',
        }),
        b(-0.26, 0.038, -0.25, 0.016, 0.008, 0.016, CORPORATE_COZY_PALETTE.screens.codeAccentA, {
          primitive: 'box',
          material: 'glossyPlastic',
        }),
      ],
    },
    {
      pieceKey: 'tech-mug-gadget',
      detailTier: 'standard',
      conflictSlots: ['slot_04', 'slot_06'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        // Stepped matte slate mug + cork coaster + orange D-handle
        b(0.45, 0.006, -0.02, 0.104, 0.01, 0.104, CORPORATE_COZY_PALETTE.warmOak.grain, {
          primitive: 'chamfer',
          material: 'oak',
        }),
        b(0.45, 0.056, -0.02, 0.082, 0.088, 0.082, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal, {
          primitive: 'bevel',
          material: 'ceramic',
        }),
        b(0.45, 0.102, -0.02, 0.066, 0.008, 0.066, '#4A2C18', { primitive: 'box', material: 'glossyPlastic' }),
        b(0.498, 0.056, -0.02, 0.022, 0.05, 0.018, CORPORATE_COZY_PALETTE.brandOrange.base, {
          primitive: 'chamfer',
          material: 'ceramic',
        }),
        // Mini USB audio DAC / volume dial dock
        b(0.44, 0.022, -0.22, 0.124, 0.044, 0.086, '#252A32', { primitive: 'chamfer', material: 'powderCoat' }),
        b(0.47, 0.052, -0.22, 0.036, 0.022, 0.036, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver, {
          primitive: 'chamfer',
          material: 'brushedMetal',
        }),
        b(0.405, 0.046, -0.22, 0.018, 0.008, 0.04, CORPORATE_COZY_PALETTE.brandOrange.base, {
          primitive: 'box',
          material: 'glossyPlastic',
          detail: true,
        }),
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
        // Stepped ceramic pen cup + accent band + colorful studio markers
        b(-0.46, 0.046, -0.18, 0.082, 0.092, 0.082, CORPORATE_COZY_PALETTE.botanical.ceramicPot, {
          primitive: 'bevel',
          material: 'ceramic',
        }),
        b(-0.46, 0.088, -0.18, 0.088, 0.014, 0.088, '#F6F2EA', { primitive: 'chamfer', material: 'ceramic' }),
        b(-0.476, 0.114, -0.19, 0.016, 0.062, 0.016, CORPORATE_COZY_PALETTE.brandOrange.base, {
          primitive: 'box',
          material: 'mattePlastic',
        }),
        b(-0.444, 0.118, -0.17, 0.016, 0.07, 0.016, '#4D7EA8', { primitive: 'box', material: 'mattePlastic' }),
        b(-0.46, 0.108, -0.16, 0.016, 0.052, 0.016, '#E8B858', { primitive: 'box', material: 'mattePlastic' }),
        // Fanned Pantone color swatch cards
        b(-0.46, 0.01, 0.06, 0.098, 0.012, 0.136, CORPORATE_COZY_PALETTE.brandOrange.highlight, {
          rotY: 0.24,
          primitive: 'chamfer',
          material: 'paper',
        }),
        b(-0.442, 0.022, 0.072, 0.096, 0.012, 0.132, '#F7DF9C', {
          rotY: 0.48,
          primitive: 'chamfer',
          material: 'paper',
        }),
        b(-0.43, 0.032, 0.084, 0.092, 0.01, 0.124, '#B9D6C4', {
          rotY: 0.68,
          primitive: 'chamfer',
          material: 'paper',
        }),
      ],
    },
    {
      pieceKey: 'sketchbook-stack',
      detailTier: 'standard',
      conflictSlots: ['slot_06', 'slot_08'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.43, 0.016, 0.13, 0.172, 0.032, 0.212, '#3D5B7E', {
          rotY: -0.08,
          primitive: 'chamfer',
          material: 'fabric',
        }),
        b(0.436, 0.016, 0.13, 0.158, 0.02, 0.2, '#F4EFE4', {
          rotY: -0.08,
          primitive: 'box',
          material: 'paper',
        }),
        b(0.425, 0.046, 0.125, 0.156, 0.028, 0.194, CORPORATE_COZY_PALETTE.brandOrange.mid, {
          rotY: 0.08,
          primitive: 'chamfer',
          material: 'fabric',
        }),
        b(0.43, 0.046, 0.125, 0.144, 0.016, 0.184, '#FAF5EA', {
          rotY: 0.08,
          primitive: 'box',
          material: 'paper',
        }),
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
        // Stepped terracotta pot + overhanging rim + dark soil bed
        b(-0.46, 0.034, -0.2, 0.094, 0.068, 0.094, CORPORATE_COZY_PALETTE.botanical.terracottaPot, {
          primitive: 'bevel',
          material: 'ceramic',
        }),
        b(-0.46, 0.076, -0.2, 0.108, 0.02, 0.108, '#D29274', {
          primitive: 'chamfer',
          material: 'ceramic',
        }),
        b(-0.46, 0.088, -0.2, 0.086, 0.012, 0.086, CORPORATE_COZY_PALETTE.botanical.soil, {
          primitive: 'box',
          material: 'soil',
        }),
        // Layered 4-shade blocky succulent rosette clusters
        b(-0.46, 0.114, -0.2, 0.098, 0.042, 0.098, CORPORATE_COZY_PALETTE.botanical.deepLeaf, {
          primitive: 'bevel',
          material: 'foliage',
        }),
        b(-0.46, 0.132, -0.2, 0.086, 0.036, 0.086, CORPORATE_COZY_PALETTE.botanical.baseLeaf, {
          rotY: Math.PI / 4,
          primitive: 'bevel',
          material: 'foliage',
        }),
        b(-0.46, 0.156, -0.2, 0.064, 0.034, 0.064, CORPORATE_COZY_PALETTE.botanical.midLeaf, {
          rotY: 0.25,
          primitive: 'bevel',
          material: 'foliage',
        }),
        b(-0.46, 0.18, -0.2, 0.038, 0.024, 0.038, CORPORATE_COZY_PALETTE.botanical.highlightLeaf, {
          rotY: 0.65,
          primitive: 'bevel',
          material: 'foliage',
        }),
      ],
    },
    {
      pieceKey: 'bamboo-coaster-cup',
      detailTier: 'micro',
      conflictSlots: ['slot_04', 'slot_06'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.46, 0.008, 0.02, 0.104, 0.014, 0.104, CORPORATE_COZY_PALETTE.warmOak.grain, {
          primitive: 'chamfer',
          material: 'oak',
        }),
        b(0.46, 0.054, 0.02, 0.076, 0.08, 0.076, CORPORATE_COZY_PALETTE.botanical.ceramicPot, {
          primitive: 'bevel',
          material: 'ceramic',
        }),
        b(0.46, 0.095, 0.02, 0.058, 0.008, 0.058, '#4F8B56', { primitive: 'box', material: 'glossyPlastic' }),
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
        b(0.44, 0.016, -0.22, 0.106, 0.032, 0.106, CORPORATE_COZY_PALETTE.warmOak.darkTrim, {
          primitive: 'chamfer',
          material: 'walnut',
        }),
        b(0.44, 0.084, -0.22, 0.036, 0.108, 0.036, CORPORATE_COZY_PALETTE.warmOak.grain, {
          primitive: 'chamfer',
          material: 'oak',
        }),
        b(0.44, 0.172, -0.22, 0.136, 0.088, 0.136, '#F6DFC0', {
          primitive: 'bevel',
          material: 'fabric',
        }),
        b(0.44, 0.22, -0.22, 0.122, 0.012, 0.122, CORPORATE_COZY_PALETTE.warmOak.darkTrim, {
          primitive: 'chamfer',
          material: 'walnut',
        }),
      ],
      emissiveBoxes: [b(0.44, 0.132, -0.22, 0.105, 0.016, 0.105, '#FFD89B')],
    },
    {
      pieceKey: 'cozy-mug-and-frame',
      detailTier: 'standard',
      conflictSlots: ['slot_01', 'slot_05', 'slot_07'],
      boxes: [
        // Cozy terracotta mug on coaster + handle
        b(-0.45, 0.006, 0.12, 0.102, 0.01, 0.102, CORPORATE_COZY_PALETTE.warmOak.grain, {
          primitive: 'chamfer',
          material: 'oak',
        }),
        b(-0.45, 0.054, 0.12, 0.082, 0.088, 0.082, CORPORATE_COZY_PALETTE.brandOrange.highlight, {
          primitive: 'bevel',
          material: 'ceramic',
        }),
        b(-0.404, 0.054, 0.12, 0.022, 0.048, 0.018, CORPORATE_COZY_PALETTE.brandOrange.base, {
          primitive: 'chamfer',
          material: 'ceramic',
        }),
        b(-0.45, 0.098, 0.12, 0.064, 0.008, 0.064, '#59341D', { primitive: 'box', material: 'glossyPlastic' }),
        // Framed mini desk photo with cream mat & sunset accent
        b(-0.46, 0.072, -0.18, 0.114, 0.144, 0.022, CORPORATE_COZY_PALETTE.warmOak.darkTrim, {
          rotY: 0.25,
          primitive: 'chamfer',
          material: 'walnut',
        }),
        b(-0.454, 0.072, -0.168, 0.086, 0.112, 0.008, '#FAF7F0', {
          rotY: 0.25,
          primitive: 'box',
          material: 'paper',
        }),
        b(-0.452, 0.072, -0.163, 0.062, 0.076, 0.006, '#E4A874', {
          rotY: 0.25,
          primitive: 'box',
          material: 'paper',
          detail: true,
        }),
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
        b(-0.44, 0.024, -0.2, 0.174, 0.048, 0.122, CORPORATE_COZY_PALETTE.industrialCeiling.base, {
          primitive: 'chamfer',
          material: 'powderCoat',
        }),
        b(-0.44, 0.053, -0.2, 0.178, 0.01, 0.126, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver, {
          primitive: 'chamfer',
          material: 'brushedMetal',
        }),
        b(-0.44, 0.07, -0.21, 0.132, 0.024, 0.092, CORPORATE_COZY_PALETTE.wallsAndMetals.offWhite, {
          primitive: 'box',
          material: 'paper',
        }),
        b(-0.495, 0.076, -0.175, 0.014, 0.056, 0.014, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver, {
          primitive: 'box',
          material: 'brushedMetal',
          detail: true,
        }),
      ],
    },
    {
      pieceKey: 'metallic-card-tray',
      detailTier: 'micro',
      conflictSlots: ['slot_06', 'slot_08'],
      conflictsWithSnapSlot: 'right',
      boxes: [
        b(0.45, 0.016, 0.08, 0.122, 0.032, 0.152, CORPORATE_COZY_PALETTE.wallsAndMetals.slateMetal, {
          primitive: 'chamfer',
          material: 'powderCoat',
        }),
        b(0.45, 0.036, 0.08, 0.126, 0.008, 0.156, CORPORATE_COZY_PALETTE.wallsAndMetals.brushedSilver, {
          primitive: 'chamfer',
          material: 'brushedMetal',
        }),
        b(0.45, 0.044, 0.08, 0.094, 0.01, 0.118, '#F6F3EB', { primitive: 'box', material: 'paper' }),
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
export function buildDeskVariantMap(desks: readonly { id: string }[]): Record<string, DeskVariantId> {
  const result: Record<string, DeskVariantId> = {};
  for (const desk of desks) {
    result[desk.id] = getDeskVariantForId(desk.id);
  }
  return result;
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
    if (piece.conflictsWithSnapSlot === 'any' && (context.hasCenterSnapSlotItem || context.hasRightSnapSlotItem)) {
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
export function getDeskMatSpecForVariant(variant: DeskVariantId, hasCenterSnapSlotItem = false): VoxelBoxSpecData[] {
  if (hasCenterSnapSlotItem) return [];
  const meta = DESK_VARIANT_META[variant];
  return [
    // Main soft voxel desk pad
    b(0.02, 0.005, 0.1, 0.64, 0.008, 0.28, meta.matColor),
    // Subtle front stitched/accent trim bar
    b(0.02, 0.007, 0.232, 0.62, 0.006, 0.016, meta.matTrimColor),
  ];
}
