import { resolvePetSpecies, type PetSpecies } from './petPersonality';
import { deriveToneRamp, voxelBox as box } from './voxelStyle';
import type { PetAccessoryStyle } from '../../kernel/types/inventory';
import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../kernel/types/voxel';
import { ASSET_DEFINITIONS, voxelAssetRegistry } from '../assets/assetRegistry';
import { decorAssetPack } from '../assets/packs/decorPack';
import { electronicsAssetPack } from '../assets/packs/electronicsPack';
import { lightingAssetPack } from '../assets/packs/lightingPack';
import { petsAssetPack } from '../assets/packs/petsPack';
import { plantsAssetPack } from '../assets/packs/plantsPack';
import { seasonalAssetPack } from '../assets/packs/seasonalPack';
import type { AssetPackModule } from '../assets/assetTypes';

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

const SYNC_PACK_BY_ID: Readonly<Record<string, AssetPackModule>> = {
  plants: plantsAssetPack,
  lighting: lightingAssetPack,
  electronics: electronicsAssetPack,
  decor: decorAssetPack,
  pets: petsAssetPack,
  seasonal: seasonalAssetPack,
};

/**
 * Pure procedural voxel model builder ("Refined Blocky – Corporate Cozy").
 * Delegates to modular AssetPack modules while preserving synchronous compatibility
 * for Shop/Inventory 3D previews and desk decorations.
 */
export function buildBaseVoxelBoxes(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] {
  const def = ASSET_DEFINITIONS[baseModel];
  const pack = SYNC_PACK_BY_ID[def.packId];
  const recipe = pack?.buildModel(baseModel, palette) ?? [];
  return def.defaultFinish ? recipe.map((part) => ({ ...def.defaultFinish, ...part })) : recipe;
}

/**
 * Generates and caches scaled VoxelBoxSpecData[] for any catalog item descriptor.
 */
export function getVoxelAssetBoxes(descriptor: VoxelRecipeDescriptor): readonly VoxelBoxSpecData[] {
  return voxelAssetRegistry.getCachedOrBuildSync(descriptor, buildBaseVoxelBoxes);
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
  const p = deriveToneRamp(palette.primary);
  const s = deriveToneRamp(palette.secondary);
  const a = deriveToneRamp(palette.accent);
  const fabric = { primitive: 'bevel', material: 'fabric' } as const;
  const frame = { primitive: 'chamfer', material: 'mattePlastic' } as const;
  const lenses = { primitive: 'box', material: 'glossyPlastic' } as const;
  const metal = { primitive: 'chamfer', material: 'brushedMetal' } as const;

  switch (style) {
    case 'bow':
      return [
        box(0, neckY + 0.004, neckZ + 0.018, 0.208, 0.026, 0.146, s.base, fabric),
        box(-0.05, neckY, neckZ + 0.102, 0.062, 0.044, 0.026, p.base, { ...fabric, rotZ: 0.12 }),
        box(0.05, neckY, neckZ + 0.102, 0.062, 0.044, 0.026, p.light, { ...fabric, rotZ: -0.12 }),
        box(0, neckY, neckZ + 0.11, 0.034, 0.032, 0.03, a.base, fabric),
        box(-0.024, neckY - 0.032, neckZ + 0.102, 0.022, 0.034, 0.014, p.shadow, { ...fabric, rotZ: -0.18 }),
        box(0.024, neckY - 0.032, neckZ + 0.102, 0.022, 0.034, 0.014, p.shadow, { ...fabric, rotZ: 0.18 }),
      ];
    case 'sunglasses':
      return [
        box(-0.06, eyeY, faceZ - 0.002, 0.084, 0.056, 0.018, a.base, frame),
        box(0.06, eyeY, faceZ - 0.002, 0.084, 0.056, 0.018, a.base, frame),
        box(-0.06, eyeY - 0.002, faceZ + 0.006, 0.068, 0.042, 0.01, p.deep, lenses),
        box(0.06, eyeY - 0.002, faceZ + 0.006, 0.068, 0.042, 0.01, p.deep, lenses),
        box(-0.074, eyeY + 0.009, faceZ + 0.012, 0.016, 0.008, 0.004, '#e8f4ff', { ...lenses, detail: true }),
        box(0.046, eyeY + 0.009, faceZ + 0.012, 0.016, 0.008, 0.004, '#e8f4ff', { ...lenses, detail: true }),
        box(0, eyeY + 0.008, faceZ, 0.046, 0.014, 0.016, a.light, frame),
        box(-0.102, eyeY + 0.006, faceZ - 0.046, 0.012, 0.014, 0.086, a.shadow, frame),
        box(0.102, eyeY + 0.006, faceZ - 0.046, 0.012, 0.014, 0.086, a.shadow, frame),
      ];
    case 'party_hat':
      return [
        box(0, crownY + 0.008, headZ, 0.128, 0.022, 0.128, p.base, fabric),
        box(0, crownY + 0.034, headZ, 0.104, 0.032, 0.104, s.base, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.066, headZ, 0.08, 0.032, 0.08, p.light, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.096, headZ, 0.056, 0.03, 0.056, s.light, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.122, headZ, 0.034, 0.024, 0.034, a.base, { primitive: 'chamfer', material: 'paper' }),
        box(0, crownY + 0.146, headZ, 0.038, 0.034, 0.038, a.highlight, fabric),
      ];
    case 'scarf':
      return [
        box(0, neckY + 0.014, neckZ + 0.01, 0.228, 0.046, 0.166, p.base, fabric),
        box(0, neckY + 0.022, neckZ + 0.014, 0.232, 0.016, 0.17, s.base, fabric),
        box(0.068, neckY - 0.046, neckZ + 0.088, 0.058, 0.096, 0.032, p.light, fabric),
        box(0.068, neckY - 0.072, neckZ + 0.09, 0.06, 0.02, 0.034, s.light, fabric),
        box(0.054, neckY - 0.102, neckZ + 0.088, 0.016, 0.022, 0.024, a.highlight, { ...fabric, detail: true }),
        box(0.082, neckY - 0.102, neckZ + 0.088, 0.016, 0.022, 0.024, a.highlight, { ...fabric, detail: true }),
      ];
    case 'bell':
      return [
        box(0, neckY + 0.01, neckZ + 0.01, 0.224, 0.036, 0.156, s.base, fabric),
        box(0, neckY + 0.012, neckZ + 0.09, 0.034, 0.04, 0.014, a.light, metal),
        box(0, neckY - 0.024, neckZ + 0.098, 0.05, 0.046, 0.05, a.base, metal),
        box(0, neckY - 0.032, neckZ + 0.101, 0.054, 0.012, 0.052, a.highlight, metal),
        box(0, neckY - 0.05, neckZ + 0.098, 0.022, 0.014, 0.022, a.shadow, { ...metal, detail: true }),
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
  voxelAssetRegistry.clearCache();
}
