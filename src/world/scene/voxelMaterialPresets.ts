import { MeshStandardMaterial } from 'three';
import { isSoftBox, softenInstances } from './softVoxelGeometry';
import type { VoxelMaterial, VoxelPrimitive } from '../../kernel/types/voxel';

export const voxelMaterialPresets = {
  oak: { roughness: 0.65, metalness: 0 },
  walnut: { roughness: 0.53, metalness: 0 },
  paintedWood: { roughness: 0.73, metalness: 0 },
  powderCoat: { roughness: 0.56, metalness: 0.26 },
  brushedMetal: { roughness: 0.36, metalness: 0.65 },
  mattePlastic: { roughness: 0.79, metalness: 0.01 },
  glossyPlastic: { roughness: 0.37, metalness: 0.02 },
  fabric: { roughness: 0.96, metalness: 0 },
  ceramic: { roughness: 0.36, metalness: 0 },
  stone: { roughness: 0.8, metalness: 0 },
  leather: { roughness: 0.65, metalness: 0 },
  paper: { roughness: 0.99, metalness: 0 },
  foliage: { roughness: 0.86, metalness: 0 },
  soil: { roughness: 1, metalness: 0 },
  screen: { roughness: 0.33, metalness: 0.04 },
  glass: { roughness: 0.21, metalness: 0.1 },
  frostedGlass: { roughness: 0.51, metalness: 0.02 },
  fur: { roughness: 0.92, metalness: 0 },
} satisfies Record<VoxelMaterial, { roughness: number; metalness: number }>;

const sharedMaterials = new Map<string, MeshStandardMaterial>();

export function getSharedVoxelSurface(
  surface: VoxelMaterial,
  primitive: VoxelPrimitive,
) {
  const key = `${surface}:${primitive}`;
  let material = sharedMaterials.get(key);
  if (!material) {
    material = new MeshStandardMaterial(voxelMaterialPresets[surface]);
    if (isSoftBox(primitive)) softenInstances(material, primitive);
    sharedMaterials.set(key, material);
  }
  return material;
}
