import type { PetAccessoryStyle } from '../../kernel/types/inventory';
import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../kernel/types/voxel';

export interface VoxelRecipeDescriptor {
  id: string;
  baseModel: VoxelBaseModelId;
  scale: number;
  palette: VoxelModelPalette;
}

export const ALL_VOXEL_BASE_MODELS: readonly VoxelBaseModelId[] = [
  'plant_cactus',
  'plant_bonsai',
  'plant_monstera',
  'lamp_modern',
  'lamp_retro',
  'figure_robot',
  'figure_cat',
  'mug_artisan',
  'book_stack',
  'photo_frame',
  'mini_speaker',
  'globe',
  'pet_corgi',
  'pet_cat',
  'pet_shiba',
  'pet_duck',
  'seasonal_lantern',
  'seasonal_tree',
  'seasonal_banner',
  'gift_box',
] as const;

const boxCache = new Map<string, readonly VoxelBoxSpecData[]>();

function box(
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
 * Pure procedural voxel model builder.
 * Every model pivots at bottom-center (y = 0) so props sit flush on desks/floors without floating.
 */
export function buildBaseVoxelBoxes(
  baseModel: VoxelBaseModelId,
  palette: VoxelModelPalette,
): VoxelBoxSpecData[] {
  const { primary, secondary, accent } = palette;

  switch (baseModel) {
    case 'plant_cactus':
      return [
        // Ceramic pot + soil
        box(0, 0.045, 0, 0.12, 0.09, 0.12, secondary),
        box(0, 0.092, 0, 0.102, 0.015, 0.102, '#5a4332'),
        // Main cactus trunk
        box(0, 0.18, 0, 0.068, 0.17, 0.068, primary),
        // Left & right arms
        box(-0.055, 0.18, 0, 0.045, 0.036, 0.045, primary),
        box(-0.072, 0.22, 0, 0.038, 0.08, 0.038, primary),
        box(0.055, 0.155, 0, 0.042, 0.034, 0.042, primary),
        box(0.07, 0.19, 0, 0.036, 0.065, 0.036, primary),
        // Tiny blossom on top
        box(0, 0.275, 0, 0.032, 0.025, 0.032, accent),
      ];

    case 'plant_bonsai':
      return [
        // Wide shallow bonsai tray
        box(0, 0.032, 0, 0.19, 0.064, 0.13, secondary),
        box(0, 0.066, 0, 0.165, 0.014, 0.105, '#59412f'),
        // Twisted trunk
        box(-0.02, 0.115, 0, 0.036, 0.095, 0.036, accent),
        box(0.01, 0.17, 0, 0.032, 0.075, 0.032, accent),
        box(-0.045, 0.155, 0.01, 0.048, 0.024, 0.026, accent),
        // Sculpted foliage pads
        box(0.015, 0.225, 0, 0.135, 0.055, 0.105, primary),
        box(-0.06, 0.185, 0.015, 0.085, 0.042, 0.078, primary),
        box(0.045, 0.26, -0.01, 0.08, 0.038, 0.07, primary),
      ];

    case 'plant_monstera':
      return [
        box(0, 0.055, 0, 0.135, 0.11, 0.135, secondary),
        box(0, 0.112, 0, 0.115, 0.014, 0.115, '#543c2c'),
        // Stems & broad voxel leaves
        box(0, 0.17, 0, 0.028, 0.12, 0.028, accent),
        box(-0.06, 0.21, 0.03, 0.095, 0.026, 0.085, primary, 0.3),
        box(0.065, 0.23, -0.02, 0.1, 0.026, 0.085, primary, -0.35),
        box(0, 0.265, -0.04, 0.105, 0.028, 0.09, primary, 0.12),
        box(0.01, 0.195, 0.07, 0.085, 0.024, 0.075, primary, -0.18),
      ];

    case 'lamp_modern':
      return [
        box(0, 0.016, 0, 0.14, 0.032, 0.14, secondary),
        box(0, 0.15, -0.02, 0.026, 0.25, 0.026, secondary),
        box(0, 0.285, 0.035, 0.032, 0.026, 0.13, secondary),
        box(0, 0.265, 0.085, 0.13, 0.032, 0.075, primary),
        box(0, 0.245, 0.085, 0.105, 0.016, 0.055, accent),
      ];

    case 'lamp_retro':
      return [
        box(0, 0.025, 0, 0.12, 0.05, 0.12, secondary),
        box(0, 0.115, 0, 0.048, 0.14, 0.048, secondary),
        // Warm fabric drum shade
        box(0, 0.225, 0, 0.165, 0.12, 0.165, primary),
        box(0, 0.168, 0, 0.145, 0.016, 0.145, accent),
        box(0, 0.292, 0, 0.035, 0.02, 0.035, secondary),
      ];

    case 'figure_robot':
      return [
        // Base plinth
        box(0, 0.012, 0, 0.12, 0.024, 0.1, secondary),
        // Legs
        box(-0.028, 0.055, 0, 0.034, 0.068, 0.04, secondary),
        box(0.028, 0.055, 0, 0.034, 0.068, 0.04, secondary),
        // Torso + chest light
        box(0, 0.13, 0, 0.105, 0.095, 0.065, primary),
        box(0, 0.135, 0.034, 0.048, 0.036, 0.012, accent),
        // Arms
        box(-0.072, 0.13, 0, 0.03, 0.08, 0.032, secondary),
        box(0.072, 0.13, 0, 0.03, 0.08, 0.032, secondary),
        // Head + visor + antenna
        box(0, 0.215, 0, 0.09, 0.075, 0.075, primary),
        box(0, 0.218, 0.039, 0.066, 0.024, 0.012, accent),
        box(0, 0.268, 0, 0.016, 0.035, 0.016, accent),
      ];

    case 'figure_cat':
      return [
        // Cushion base
        box(0, 0.016, 0, 0.13, 0.032, 0.13, secondary),
        // Lucky cat body
        box(0, 0.085, 0, 0.095, 0.11, 0.085, primary),
        // Raised paw
        box(0.058, 0.135, 0.02, 0.032, 0.065, 0.032, primary),
        // Head + ears + collar
        box(0, 0.175, 0.005, 0.09, 0.078, 0.08, primary),
        box(-0.032, 0.225, 0.005, 0.026, 0.032, 0.024, primary),
        box(0.032, 0.225, 0.005, 0.026, 0.032, 0.024, primary),
        box(0, 0.132, 0.044, 0.075, 0.018, 0.016, accent),
        box(-0.022, 0.18, 0.046, 0.014, 0.014, 0.008, '#1e2229'),
        box(0.022, 0.18, 0.046, 0.014, 0.014, 0.008, '#1e2229'),
      ];

    case 'mug_artisan':
      return [
        // Coaster
        box(0, 0.008, 0, 0.125, 0.016, 0.125, secondary),
        // Ceramic body
        box(0, 0.07, 0, 0.092, 0.11, 0.092, primary),
        // Accent band + handle + coffee top
        box(0, 0.065, 0, 0.096, 0.028, 0.096, accent),
        box(0.058, 0.07, 0, 0.032, 0.065, 0.024, primary),
        box(0, 0.126, 0, 0.074, 0.01, 0.074, '#4a2c18'),
      ];

    case 'book_stack':
      return [
        box(0, 0.02, 0, 0.18, 0.04, 0.135, primary),
        box(0.005, 0.02, 0.004, 0.165, 0.032, 0.122, '#f4f1ea'),
        box(-0.008, 0.058, -0.005, 0.165, 0.036, 0.125, secondary, 0.12),
        box(0.006, 0.094, 0.004, 0.15, 0.036, 0.115, accent, -0.1),
      ];

    case 'photo_frame':
      return [
        // Stand leg
        box(0, 0.05, -0.038, 0.032, 0.1, 0.06, secondary),
        // Outer frame
        box(0, 0.095, 0, 0.155, 0.19, 0.026, primary),
        // Inner mat + artwork
        box(0, 0.095, 0.014, 0.122, 0.152, 0.008, '#f8fafc'),
        box(0, 0.098, 0.018, 0.095, 0.118, 0.006, accent),
        box(-0.02, 0.12, 0.021, 0.035, 0.035, 0.005, secondary),
      ];

    case 'mini_speaker':
      return [
        box(0, 0.065, 0, 0.17, 0.13, 0.095, primary),
        box(-0.042, 0.065, 0.049, 0.058, 0.058, 0.012, secondary),
        box(0.042, 0.065, 0.049, 0.058, 0.058, 0.012, secondary),
        box(-0.042, 0.065, 0.056, 0.026, 0.026, 0.008, accent),
        box(0.042, 0.065, 0.056, 0.026, 0.026, 0.008, accent),
        box(0, 0.134, 0, 0.12, 0.012, 0.04, accent),
      ];

    case 'globe':
      return [
        box(0, 0.015, 0, 0.12, 0.03, 0.12, secondary),
        box(0, 0.055, 0, 0.028, 0.06, 0.028, secondary),
        // Meridian cradle
        box(0.072, 0.145, 0, 0.018, 0.14, 0.022, secondary),
        // Voxel Earth sphere approximation
        box(0, 0.145, 0, 0.115, 0.115, 0.115, primary),
        box(-0.025, 0.16, 0.052, 0.048, 0.042, 0.016, accent),
        box(0.03, 0.125, 0.052, 0.042, 0.038, 0.016, accent),
        box(0.01, 0.16, -0.052, 0.055, 0.04, 0.016, accent),
      ];

    case 'pet_corgi':
      return [
        // 4 short legs + distinct white paws
        box(-0.085, 0.068, 0.12, 0.058, 0.12, 0.058, primary),
        box(0.085, 0.068, 0.12, 0.058, 0.12, 0.058, primary),
        box(-0.085, 0.068, -0.12, 0.058, 0.12, 0.058, primary),
        box(0.085, 0.068, -0.12, 0.058, 0.12, 0.058, primary),
        box(-0.085, 0.018, 0.132, 0.062, 0.036, 0.072, secondary),
        box(0.085, 0.018, 0.132, 0.062, 0.036, 0.072, secondary),
        box(-0.085, 0.018, -0.108, 0.062, 0.036, 0.072, secondary),
        box(0.085, 0.018, -0.108, 0.062, 0.036, 0.072, secondary),
        // Long fluffy corgi body + white chest/belly ruff
        box(0, 0.19, 0, 0.24, 0.17, 0.38, primary),
        box(0, 0.145, 0.02, 0.21, 0.075, 0.34, secondary),
        box(0, 0.195, 0.17, 0.21, 0.13, 0.06, secondary),
        // Fluffy stub tail
        box(0, 0.225, -0.21, 0.075, 0.075, 0.075, secondary),
        // Head + layered muzzle + nose + big upright ears with inner ear detail
        box(0, 0.305, 0.19, 0.22, 0.19, 0.2, primary),
        box(0, 0.265, 0.3, 0.125, 0.085, 0.095, secondary),
        box(0, 0.288, 0.352, 0.044, 0.032, 0.028, '#1e2229'),
        box(-0.075, 0.435, 0.17, 0.065, 0.105, 0.045, primary),
        box(0.075, 0.435, 0.17, 0.065, 0.105, 0.045, primary),
        box(-0.075, 0.43, 0.196, 0.036, 0.068, 0.012, accent),
        box(0.075, 0.43, 0.196, 0.036, 0.068, 0.012, accent),
        // Expressive eyes + tiny micro glint
        box(-0.056, 0.325, 0.292, 0.034, 0.038, 0.014, '#1b1f26'),
        box(0.056, 0.325, 0.292, 0.034, 0.038, 0.014, '#1b1f26'),
        box(-0.049, 0.335, 0.301, 0.012, 0.012, 0.008, '#ffffff'),
        box(0.063, 0.335, 0.301, 0.012, 0.012, 0.008, '#ffffff'),
      ];

    case 'pet_cat':
      return [
        // 4 slender legs + soft paws
        box(-0.075, 0.08, 0.11, 0.048, 0.14, 0.048, primary),
        box(0.075, 0.08, 0.11, 0.048, 0.14, 0.048, primary),
        box(-0.075, 0.08, -0.11, 0.048, 0.14, 0.048, primary),
        box(0.075, 0.08, -0.11, 0.048, 0.14, 0.048, primary),
        box(-0.075, 0.016, 0.122, 0.052, 0.032, 0.062, secondary),
        box(0.075, 0.016, 0.122, 0.052, 0.032, 0.062, secondary),
        box(-0.075, 0.016, -0.098, 0.052, 0.032, 0.062, secondary),
        box(0.075, 0.016, -0.098, 0.052, 0.032, 0.062, secondary),
        // Sleek body + belly + tabby stripes
        box(0, 0.2, 0, 0.21, 0.16, 0.34, primary),
        box(0, 0.16, 0.03, 0.17, 0.06, 0.28, secondary),
        box(0, 0.282, 0.04, 0.18, 0.018, 0.045, accent),
        box(0, 0.282, -0.06, 0.18, 0.018, 0.045, accent),
        // Curled upright tail
        box(0, 0.27, -0.19, 0.045, 0.16, 0.045, primary),
        box(0, 0.365, -0.165, 0.045, 0.048, 0.08, accent),
        // Head + cheek muzzle + pink nose + pointed ears with inner pink
        box(0, 0.315, 0.175, 0.21, 0.18, 0.18, primary),
        box(0, 0.275, 0.268, 0.115, 0.068, 0.042, secondary),
        box(0, 0.292, 0.292, 0.032, 0.022, 0.016, '#e58a8a'),
        box(-0.07, 0.428, 0.175, 0.056, 0.078, 0.042, primary),
        box(0.07, 0.428, 0.175, 0.056, 0.078, 0.042, primary),
        box(-0.07, 0.424, 0.197, 0.028, 0.046, 0.01, '#e8a2a2'),
        box(0.07, 0.424, 0.197, 0.028, 0.046, 0.01, '#e8a2a2'),
        // Expressive eyes + glint
        box(-0.055, 0.325, 0.268, 0.034, 0.036, 0.012, '#1d2229'),
        box(0.055, 0.325, 0.268, 0.034, 0.036, 0.012, '#1d2229'),
        box(-0.048, 0.334, 0.276, 0.011, 0.011, 0.008, '#ffffff'),
        box(0.062, 0.334, 0.276, 0.011, 0.011, 0.008, '#ffffff'),
      ];

    case 'pet_shiba':
      return [
        // 4 sturdy legs + cream paws
        box(-0.085, 0.09, 0.12, 0.058, 0.15, 0.058, primary),
        box(0.085, 0.09, 0.12, 0.058, 0.15, 0.058, primary),
        box(-0.085, 0.09, -0.12, 0.058, 0.15, 0.058, primary),
        box(0.085, 0.09, -0.12, 0.058, 0.15, 0.058, primary),
        box(-0.085, 0.018, 0.132, 0.062, 0.036, 0.072, secondary),
        box(0.085, 0.018, 0.132, 0.062, 0.036, 0.072, secondary),
        box(-0.085, 0.018, -0.108, 0.062, 0.036, 0.072, secondary),
        box(0.085, 0.018, -0.108, 0.062, 0.036, 0.072, secondary),
        // Body + cream chest
        box(0, 0.22, 0, 0.24, 0.18, 0.36, primary),
        box(0, 0.19, 0.16, 0.2, 0.13, 0.08, secondary),
        // Curled Shiba tail over back
        box(0, 0.33, -0.18, 0.07, 0.12, 0.07, primary),
        box(0, 0.38, -0.13, 0.07, 0.065, 0.09, secondary),
        // Head + cream cheeks + Shiba eyebrow dots + triangular ears
        box(0, 0.345, 0.185, 0.23, 0.2, 0.2, primary),
        box(0, 0.305, 0.275, 0.16, 0.095, 0.072, secondary),
        box(0, 0.322, 0.316, 0.042, 0.032, 0.025, '#1e2229'),
        box(-0.056, 0.398, 0.286, 0.024, 0.016, 0.01, secondary),
        box(0.056, 0.398, 0.286, 0.024, 0.016, 0.01, secondary),
        box(-0.075, 0.47, 0.175, 0.06, 0.088, 0.045, primary),
        box(0.075, 0.47, 0.175, 0.06, 0.088, 0.045, primary),
        box(-0.075, 0.466, 0.198, 0.032, 0.052, 0.01, secondary),
        box(0.075, 0.466, 0.198, 0.032, 0.052, 0.01, secondary),
        // Eyes + glint
        box(-0.055, 0.365, 0.288, 0.032, 0.034, 0.012, '#1c2026'),
        box(0.055, 0.365, 0.288, 0.032, 0.034, 0.012, '#1c2026'),
        box(-0.048, 0.373, 0.295, 0.011, 0.011, 0.008, '#ffffff'),
        box(0.062, 0.373, 0.295, 0.011, 0.011, 0.008, '#ffffff'),
      ];

    case 'pet_duck':
      return [
        // Orange webbed feet
        box(-0.065, 0.022, 0.03, 0.072, 0.044, 0.12, accent),
        box(0.065, 0.022, 0.03, 0.072, 0.044, 0.12, accent),
        // Plump round duck body + layered wings
        box(0, 0.155, 0, 0.24, 0.21, 0.31, primary),
        box(-0.135, 0.165, -0.01, 0.042, 0.13, 0.185, secondary),
        box(0.135, 0.165, -0.01, 0.042, 0.13, 0.185, secondary),
        // Tail tuft
        box(0, 0.205, -0.18, 0.1, 0.08, 0.08, primary),
        // Head + tiny tuft + layered orange bill + eyes with glint
        box(0, 0.315, 0.11, 0.19, 0.17, 0.18, primary),
        box(0, 0.41, 0.11, 0.045, 0.032, 0.065, secondary),
        box(0, 0.288, 0.23, 0.115, 0.042, 0.1, accent),
        box(0, 0.264, 0.22, 0.095, 0.024, 0.078, '#c85f2a'),
        box(-0.055, 0.335, 0.202, 0.032, 0.034, 0.012, '#1e2229'),
        box(0.055, 0.335, 0.202, 0.032, 0.034, 0.012, '#1e2229'),
        box(-0.048, 0.343, 0.209, 0.011, 0.011, 0.008, '#ffffff'),
        box(0.062, 0.343, 0.209, 0.011, 0.011, 0.008, '#ffffff'),
      ];

    case 'seasonal_lantern':
      return [
        // Base/tassel
        box(0, 0.03, 0, 0.04, 0.06, 0.04, accent),
        box(0, 0.075, 0, 0.095, 0.028, 0.095, secondary),
        // Glowing lantern globe
        box(0, 0.165, 0, 0.165, 0.155, 0.165, primary),
        box(0, 0.165, 0, 0.18, 0.04, 0.18, accent),
        box(0, 0.255, 0, 0.095, 0.028, 0.095, secondary),
        box(0, 0.29, 0, 0.024, 0.05, 0.024, accent),
      ];

    case 'seasonal_tree':
      return [
        // Pot + trunk
        box(0, 0.055, 0, 0.15, 0.11, 0.15, secondary),
        box(0, 0.16, 0, 0.055, 0.11, 0.055, '#6b492f'),
        // Layered festive foliage / blossoms
        box(0, 0.24, 0, 0.22, 0.09, 0.22, primary),
        box(0, 0.32, 0, 0.16, 0.085, 0.16, primary),
        box(0, 0.39, 0, 0.1, 0.075, 0.1, primary),
        // Ornaments / blossoms / star topper
        box(0, 0.45, 0, 0.05, 0.05, 0.05, accent),
        box(-0.085, 0.24, 0.085, 0.034, 0.034, 0.034, accent),
        box(0.085, 0.24, -0.07, 0.034, 0.034, 0.034, accent),
        box(0.06, 0.325, 0.065, 0.032, 0.032, 0.032, accent),
      ];

    case 'seasonal_banner':
      return [
        // Stand base & poles
        box(-0.09, 0.015, 0, 0.06, 0.03, 0.08, secondary),
        box(0.09, 0.015, 0, 0.06, 0.03, 0.08, secondary),
        box(-0.09, 0.16, 0, 0.022, 0.28, 0.022, secondary),
        box(0.09, 0.16, 0, 0.022, 0.28, 0.022, secondary),
        // Banner cloth + festive trim
        box(0, 0.215, 0, 0.18, 0.125, 0.022, primary),
        box(0, 0.265, 0, 0.195, 0.022, 0.028, accent),
        box(0, 0.165, 0, 0.195, 0.022, 0.028, accent),
      ];

    case 'gift_box':
      return [
        // Gift cube + lid
        box(0, 0.065, 0, 0.15, 0.13, 0.15, primary),
        box(0, 0.14, 0, 0.165, 0.032, 0.165, secondary),
        // Cross ribbon
        box(0, 0.08, 0, 0.168, 0.155, 0.034, accent),
        box(0, 0.08, 0, 0.034, 0.155, 0.168, accent),
        // Top bow loops
        box(-0.035, 0.175, 0, 0.055, 0.038, 0.04, accent),
        box(0.035, 0.175, 0, 0.055, 0.038, 0.04, accent),
      ];
  }
}

/**
 * Generates and caches scaled VoxelBoxSpecData[] for any catalog item descriptor.
 */
export function getVoxelAssetBoxes(descriptor: VoxelRecipeDescriptor): readonly VoxelBoxSpecData[] {
  const key = `${descriptor.id}|${descriptor.baseModel}|${descriptor.scale}|${descriptor.palette.primary}|${descriptor.palette.secondary}|${descriptor.palette.accent}`;
  const cached = boxCache.get(key);
  if (cached) return cached;

  const raw = buildBaseVoxelBoxes(descriptor.baseModel, descriptor.palette);
  const s = descriptor.scale;
  const scaled: VoxelBoxSpecData[] = raw.map((b) => ({
    pos: [b.pos[0] * s, b.pos[1] * s, b.pos[2] * s],
    scale: [b.scale[0] * s, b.scale[1] * s, b.scale[2] * s],
    ...(b.rotY !== undefined ? { rotY: b.rotY } : {}),
    color: b.color,
  }));

  boxCache.set(key, scaled);
  return scaled;
}

/**
 * Generates accessory voxels positioned cleanly on the pet's head/neck anchor.
 */
export function buildPetAccessoryBoxes(
  style: PetAccessoryStyle,
  palette: VoxelModelPalette,
  petModel: VoxelBaseModelId,
): VoxelBoxSpecData[] {
  const headY = petModel === 'pet_shiba' ? 0.35 : petModel === 'pet_duck' ? 0.32 : 0.31;
  const headZ = petModel === 'pet_duck' ? 0.11 : 0.185;
  const neckY = headY - 0.105;
  const neckZ = headZ - 0.035;

  switch (style) {
    case 'bow':
      return [
        box(-0.052, neckY, neckZ + 0.1, 0.065, 0.045, 0.03, palette.primary),
        box(0.052, neckY, neckZ + 0.1, 0.065, 0.045, 0.03, palette.primary),
        box(0, neckY, neckZ + 0.108, 0.036, 0.036, 0.034, palette.accent),
      ];
    case 'sunglasses':
      return [
        box(-0.06, headY + 0.02, headZ + 0.105, 0.075, 0.048, 0.022, palette.primary),
        box(0.06, headY + 0.02, headZ + 0.105, 0.075, 0.048, 0.022, palette.primary),
        box(0, headY + 0.026, headZ + 0.105, 0.05, 0.018, 0.02, palette.accent),
      ];
    case 'party_hat':
      return [
        box(0, headY + 0.12, headZ, 0.12, 0.045, 0.12, palette.primary),
        box(0, headY + 0.175, headZ, 0.08, 0.065, 0.08, palette.secondary),
        box(0, headY + 0.23, headZ, 0.045, 0.05, 0.045, palette.accent),
      ];
    case 'scarf':
      return [
        box(0, neckY + 0.015, neckZ + 0.01, 0.235, 0.055, 0.16, palette.primary),
        box(0.07, neckY - 0.055, neckZ + 0.085, 0.062, 0.11, 0.036, palette.secondary),
      ];
    case 'bell':
      return [
        box(0, neckY + 0.01, neckZ + 0.01, 0.225, 0.035, 0.15, palette.secondary),
        box(0, neckY - 0.032, neckZ + 0.095, 0.052, 0.052, 0.052, palette.accent),
      ];
  }
}

/**
 * Transforms local voxel boxes into world space around an anchor (x, y, z, rotY).
 */
export function transformVoxelBoxesToWorld(
  boxes: readonly VoxelBoxSpecData[],
  originX: number,
  originY: number,
  originZ: number,
  rotY = 0,
): VoxelBoxSpecData[] {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return boxes.map((b) => {
    const lx = b.pos[0];
    const ly = b.pos[1];
    const lz = b.pos[2];
    return {
      pos: [
        originX + lx * cos + lz * sin,
        originY + ly,
        originZ - lx * sin + lz * cos,
      ],
      scale: b.scale,
      rotY: rotY + (b.rotY ?? 0),
      color: b.color,
    };
  });
}

export function clearVoxelAssetCache(): void {
  boxCache.clear();
}
