import { resolvePetSpecies, type PetSpecies } from './petPersonality';
import { buildPetRigParts, flattenPetRig } from './petVoxelRecipes';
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
  'mini_fan',
  'digital_clock',
  'aquarium',
  'desk_radio',
  'living_plant',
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
 * Pure procedural voxel model builder.
 * Every model pivots at bottom-center (y = 0) so props sit flush on desks/floors without floating.
 */
function buildRecipe(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] {
  const { primary, secondary, accent } = palette;

  switch (baseModel) {
    case 'plant_cactus':
      return [
        // Ceramic pot + soil
        box(0, 0.045, 0, 0.12, 0.09, 0.12, secondary, { primitive: 'cylinder', material: 'ceramic' }),
        box(0, 0.082, 0, 0.13, 0.027, 0.13, secondary, { primitive: 'cylinder', material: 'ceramic' }),
        box(0, 0.092, 0, 0.102, 0.015, 0.102, '#5a4332', { primitive: 'cylinder', material: 'soil' }),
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
        box(0, 0.032, 0, 0.19, 0.064, 0.13, secondary, { primitive: 'panel', material: 'ceramic' }),
        box(0, 0.066, 0, 0.165, 0.014, 0.105, '#59412f', { material: 'soil' }),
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
        box(0, 0.055, 0, 0.135, 0.11, 0.135, secondary, { primitive: 'cylinder', material: 'ceramic' }),
        box(0, 0.112, 0, 0.115, 0.014, 0.115, '#543c2c', { primitive: 'cylinder', material: 'soil' }),
        // Stems & broad voxel leaves
        box(0, 0.17, 0, 0.028, 0.12, 0.028, accent),
        box(-0.06, 0.21, 0.03, 0.095, 0.026, 0.085, primary, { rotY: 0.3, rotZ: 0.35 }),
        box(0.065, 0.23, -0.02, 0.1, 0.026, 0.085, primary, { rotY: -0.35, rotZ: -0.3 }),
        box(0, 0.265, -0.04, 0.105, 0.028, 0.09, primary, 0.12),
        box(0.01, 0.195, 0.07, 0.085, 0.024, 0.075, primary, -0.18),
      ];

    case 'lamp_modern':
      return [
        box(0, 0.016, 0, 0.14, 0.032, 0.14, secondary, { primitive: 'cylinder' }),
        box(0, 0.15, -0.02, 0.026, 0.25, 0.026, secondary),
        box(0, 0.285, 0.035, 0.032, 0.026, 0.13, secondary),
        box(0, 0.265, 0.085, 0.13, 0.032, 0.075, primary),
        box(0, 0.245, 0.085, 0.105, 0.016, 0.055, accent, { material: 'glossyPlastic' }),
      ];

    case 'lamp_retro':
      return [
        box(0, 0.025, 0, 0.12, 0.05, 0.12, secondary),
        box(0, 0.115, 0, 0.048, 0.14, 0.048, secondary),
        // Warm fabric drum shade
        box(0, 0.225, 0, 0.165, 0.12, 0.165, primary, { primitive: 'cylinder', material: 'fabric' }),
        box(0, 0.172, 0, 0.168, 0.012, 0.168, secondary, { primitive: 'cylinder', material: 'brushedMetal' }),
        box(0, 0.168, 0, 0.145, 0.016, 0.145, accent),
        box(0, 0.292, 0, 0.035, 0.02, 0.035, secondary),
      ];

    case 'mini_fan':
      return [
        box(0, 0.022, 0, 0.18, 0.044, 0.14, secondary, { primitive: 'chamfer' }),
        box(0, 0.105, 0, 0.032, 0.16, 0.035, secondary),
        box(0, 0.19, -0.015, 0.16, 0.16, 0.045, primary, { primitive: 'bevel' }),
        box(0, 0.19, 0.032, 0.032, 0.032, 0.018, accent, { primitive: 'bevel' }),
      ];

    case 'digital_clock':
      return [
        box(0, 0.062, 0, 0.24, 0.124, 0.09, secondary, { primitive: 'bevel' }),
        box(0, 0.065, 0.047, 0.204, 0.09, 0.015, primary, { material: 'screen' }),
        box(0, 0.105, -0.015, 0.055, 0.04, 0.025, accent),
      ];

    case 'aquarium':
      return [
        box(0, 0.022, 0, 0.28, 0.044, 0.17, secondary),
        box(0, 0.235, 0, 0.28, 0.026, 0.17, primary),
        ...[-0.133, 0.133].flatMap((x) => [-0.079, 0.079].map((z) => box(x, 0.134, z, 0.012, 0.206, 0.012, primary))),
        box(0, 0.052, 0, 0.247, 0.026, 0.135, '#dbbc85'),
        box(-0.081, 0.083, -0.029, 0.016, 0.06, 0.016, accent),
        box(-0.076, 0.104, -0.024, 0.038, 0.016, 0.018, '#70b782', { rotZ: 0.3 }),
      ];

    case 'desk_radio':
      return [
        box(0, 0.074, 0, 0.235, 0.148, 0.11, primary, { primitive: 'bevel', material: 'paintedWood' }),
        box(-0.06, 0.076, 0.06, 0.085, 0.096, 0.012, secondary, { material: 'fabric' }),
        box(0.044, 0.102, 0.062, 0.085, 0.044, 0.012, '#193f3c', { material: 'screen' }),
        box(0.042, 0.044, 0.064, 0.034, 0.028, 0.018, accent, { primitive: 'bevel' }),
        box(0.07, 0.169, -0.028, 0.012, 0.09, 0.012, secondary, { rotZ: -0.32 }),
      ];

    case 'living_plant':
      return [
        box(0, 0.045, 0, 0.14, 0.09, 0.14, secondary, { primitive: 'cylinder', material: 'ceramic' }),
        box(0, 0.09, 0, 0.123, 0.018, 0.123, '#543c2c', { primitive: 'cylinder', material: 'soil' }),
        box(0, 0.127, 0, 0.02, 0.072, 0.02, primary),
        box(0, 0.16, 0, 0.052, 0.029, 0.038, accent, { rotZ: 0.35 }),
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
        box(0, 0.218, 0.039, 0.066, 0.024, 0.012, accent, { material: 'screen' }),
        box(0, 0.268, 0, 0.016, 0.035, 0.016, accent),
      ];

    case 'figure_cat':
      return [
        // Cushion base
        box(0, 0.016, 0, 0.13, 0.032, 0.13, secondary),
        // Lucky cat body
        box(0, 0.085, 0, 0.095, 0.11, 0.085, primary),
        // Raised paw
        box(0.058, 0.135, 0.02, 0.032, 0.065, 0.032, primary, { rotZ: -0.21 }),
        box(0.058, 0.165, 0.028, 0.034, 0.022, 0.03, primary),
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
        box(0, 0.008, 0, 0.125, 0.016, 0.125, secondary, { material: 'walnut' }),
        box(0, 0.07, 0, 0.093, 0.11, 0.093, primary),
        box(0, 0.064, 0, 0.095, 0.028, 0.095, accent),
        box(0.055, 0.095, 0, 0.034, 0.018, 0.021, primary, { primitive: 'soft' }),
        box(0.055, 0.048, 0, 0.034, 0.018, 0.021, primary, { primitive: 'soft' }),
        box(0.071, 0.072, 0, 0.016, 0.047, 0.021, primary, { primitive: 'soft' }),
        box(0, 0.126, 0, 0.076, 0.008, 0.076, '#5d3926', { material: 'glossyPlastic' }),
      ];

    case 'book_stack':
      return [
        box(0, 0.02, 0, 0.18, 0.04, 0.135, primary),
        box(0.007, 0.02, 0.008, 0.172, 0.026, 0.129, '#f4f1ea', { material: 'paper' }),
        box(-0.008, 0.058, -0.005, 0.165, 0.036, 0.125, secondary, 0.12),
        box(-0.003, 0.058, 0.001, 0.158, 0.024, 0.12, '#e8dfce', { material: 'paper', rotY: 0.12 }),
        box(0.006, 0.094, 0.004, 0.15, 0.036, 0.115, accent, -0.1),
        box(0.017, 0.114, 0.008, 0.06, 0.004, 0.035, '#f3e9cd', { material: 'paper', rotY: -0.1, detail: true }),
      ];

    case 'photo_frame':
      return [
        // Stand leg
        box(0, 0.05, -0.038, 0.032, 0.1, 0.06, secondary),
        // Outer frame
        box(0, 0.095, 0, 0.155, 0.19, 0.026, primary),
        // Inner mat + artwork
        box(0, 0.095, 0.014, 0.122, 0.152, 0.008, '#f8fafc', { material: 'paper' }),
        box(0, 0.098, 0.018, 0.095, 0.118, 0.006, accent),
        box(-0.02, 0.12, 0.021, 0.035, 0.035, 0.005, secondary),
      ];

    case 'mini_speaker':
      return [
        box(0, 0.065, 0, 0.17, 0.13, 0.095, primary),
        box(-0.042, 0.065, 0.049, 0.058, 0.012, 0.058, secondary, {
          primitive: 'cylinder',
          rotX: Math.PI / 2,
          material: 'fabric',
        }),
        box(0.042, 0.065, 0.049, 0.058, 0.012, 0.058, secondary, {
          primitive: 'cylinder',
          rotX: Math.PI / 2,
          material: 'fabric',
        }),
        box(-0.042, 0.065, 0.056, 0.026, 0.008, 0.026, accent, { primitive: 'cylinder', rotX: Math.PI / 2 }),
        box(0.042, 0.065, 0.056, 0.026, 0.008, 0.026, accent, { primitive: 'cylinder', rotX: Math.PI / 2 }),
        box(0, 0.134, 0, 0.12, 0.012, 0.04, accent),
        box(0.064, 0.1, 0.049, 0.012, 0.009, 0.008, '#a7c6a8', { detail: true }),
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
    case 'pet_cat':
    case 'pet_shiba':
    case 'pet_duck':
      return flattenPetRig(buildPetRigParts(baseModel, palette));

    case 'seasonal_lantern':
      return [
        // Base/tassel
        box(0, 0.03, 0, 0.04, 0.06, 0.04, accent),
        box(0, 0.075, 0, 0.095, 0.028, 0.095, secondary),
        // Glowing lantern globe
        box(0, 0.165, 0, 0.165, 0.155, 0.165, primary, { primitive: 'cylinder', material: 'frostedGlass' }),
        box(0, 0.165, 0, 0.18, 0.04, 0.18, accent, { primitive: 'cylinder' }),
        box(0, 0.255, 0, 0.095, 0.028, 0.095, secondary),
        box(0, 0.29, 0, 0.024, 0.05, 0.024, accent),
      ];

    case 'seasonal_tree':
      return [
        // Pot + trunk
        box(0, 0.055, 0, 0.15, 0.11, 0.15, secondary, { primitive: 'cylinder', material: 'ceramic' }),
        box(0, 0.16, 0, 0.055, 0.11, 0.055, '#6b492f'),
        // Layered festive foliage / blossoms
        box(0, 0.24, 0, 0.22, 0.09, 0.22, primary, { primitive: 'cone' }),
        box(0, 0.32, 0, 0.16, 0.085, 0.16, primary, { primitive: 'cone' }),
        box(0, 0.39, 0, 0.1, 0.075, 0.1, primary, { primitive: 'cone' }),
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

const MODEL_FINISH: Partial<Record<VoxelBaseModelId, Pick<VoxelBoxSpecData, 'primitive' | 'material'>>> = {
  plant_cactus: { primitive: 'soft', material: 'foliage' },
  plant_monstera: { primitive: 'soft', material: 'foliage' },
  plant_bonsai: { primitive: 'soft', material: 'foliage' },
  lamp_modern: { primitive: 'chamfer', material: 'powderCoat' },
  lamp_retro: { primitive: 'cylinder', material: 'brushedMetal' },
  figure_robot: { primitive: 'chamfer', material: 'powderCoat' },
  figure_cat: { primitive: 'soft', material: 'ceramic' },
  mug_artisan: { primitive: 'cylinder', material: 'ceramic' },
  book_stack: { primitive: 'bevel', material: 'fabric' },
  photo_frame: { primitive: 'panel', material: 'paintedWood' },
  mini_speaker: { primitive: 'soft', material: 'mattePlastic' },
  globe: { primitive: 'soft', material: 'mattePlastic' },
  seasonal_lantern: { primitive: 'bevel', material: 'paper' },
  seasonal_tree: { primitive: 'soft', material: 'foliage' },
  seasonal_banner: { primitive: 'bevel', material: 'fabric' },
  gift_box: { primitive: 'bevel', material: 'paper' },
};

export function buildBaseVoxelBoxes(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] {
  const recipe = buildRecipe(baseModel, palette);
  const finish = MODEL_FINISH[baseModel];
  return finish ? recipe.map((part) => ({ ...finish, ...part })) : recipe;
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
    ...b,
    pos: [b.pos[0] * s, b.pos[1] * s, b.pos[2] * s],
    scale: [b.scale[0] * s, b.scale[1] * s, b.scale[2] * s],
  }));

  if (boxCache.size >= 384) {
    const oldest = boxCache.keys().next().value;
    if (oldest !== undefined) boxCache.delete(oldest);
  }
  boxCache.set(key, scaled);
  return scaled;
}

/**
 * Generates accessory voxels positioned cleanly on the pet's head/neck anchor.
 */
const ACCESSORY_ANCHORS = {
  pet_corgi: { eyeY: 0.326, faceZ: 0.325, crownY: 0.4, headZ: 0.184, neckY: 0.243, neckZ: 0.133 },
  pet_cat: { eyeY: 0.331, faceZ: 0.29, crownY: 0.401, headZ: 0.176, neckY: 0.246, neckZ: 0.116 },
  pet_shiba: { eyeY: 0.365, faceZ: 0.317, crownY: 0.449, headZ: 0.187, neckY: 0.275, neckZ: 0.139 },
  pet_duck: { eyeY: 0.339, faceZ: 0.232, crownY: 0.406, headZ: 0.111, neckY: 0.245, neckZ: 0.103 },
} satisfies Record<PetSpecies, Record<string, number>>;

export function buildPetAccessoryBoxes(
  style: PetAccessoryStyle,
  palette: VoxelModelPalette,
  petModel: VoxelBaseModelId,
): VoxelBoxSpecData[] {
  const { eyeY, faceZ, crownY, headZ, neckY, neckZ } = ACCESSORY_ANCHORS[resolvePetSpecies(petModel)];
  const fabric = { primitive: 'soft', material: 'fabric' } as const;
  const lenses = { primitive: 'panel', material: 'glossyPlastic' } as const;
  const metal = { primitive: 'soft', material: 'brushedMetal' } as const;

  switch (style) {
    case 'bow':
      return [
        box(-0.052, neckY, neckZ + 0.1, 0.065, 0.045, 0.03, palette.primary, fabric),
        box(0.052, neckY, neckZ + 0.1, 0.065, 0.045, 0.03, palette.primary, fabric),
        box(0, neckY, neckZ + 0.108, 0.036, 0.036, 0.034, palette.accent, fabric),
      ];
    case 'sunglasses':
      return [
        box(-0.06, eyeY, faceZ, 0.081, 0.054, 0.025, palette.primary, lenses),
        box(0.06, eyeY, faceZ, 0.081, 0.054, 0.025, palette.primary, lenses),
        box(0, eyeY + 0.005, faceZ, 0.049, 0.014, 0.019, palette.accent, lenses),
      ];
    case 'party_hat':
      return [
        box(0, crownY + 0.007, headZ, 0.12, 0.022, 0.12, palette.primary, fabric),
        box(0, crownY + 0.074, headZ, 0.104, 0.128, 0.104, palette.secondary, { primitive: 'cone', material: 'paper' }),
        box(0, crownY + 0.143, headZ, 0.037, 0.035, 0.037, palette.accent, fabric),
      ];
    case 'scarf':
      return [
        box(0, neckY + 0.015, neckZ + 0.01, 0.224, 0.051, 0.16, palette.primary, fabric),
        box(0.07, neckY - 0.055, neckZ + 0.085, 0.062, 0.11, 0.036, palette.secondary, fabric),
      ];
    case 'bell':
      return [
        box(0, neckY + 0.01, neckZ + 0.01, 0.22, 0.035, 0.15, palette.secondary, fabric),
        box(0, neckY - 0.032, neckZ + 0.095, 0.052, 0.052, 0.052, palette.accent, metal),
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
      ...b,
      pos: [originX + lx * cos + lz * sin, originY + ly, originZ - lx * sin + lz * cos],
      rotY: rotY + (b.rotY ?? 0),
    };
  });
}

export function clearVoxelAssetCache(): void {
  boxCache.clear();
}
