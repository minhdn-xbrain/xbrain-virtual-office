import { MeshStandardMaterial } from 'three';
import { isSoftBox, softenInstances } from './softVoxelGeometry';
import type { VoxelMaterial, VoxelPrimitive } from '../../kernel/types/voxel';

export const voxelMaterialPresets = {
  oak: { roughness: 0.72, metalness: 0.0, flatShading: true },
  walnut: { roughness: 0.6, metalness: 0.0, flatShading: true },
  paintedWood: { roughness: 0.74, metalness: 0.0, flatShading: true },
  powderCoat: { roughness: 0.54, metalness: 0.24, flatShading: true },
  brushedMetal: { roughness: 0.34, metalness: 0.58, flatShading: true },
  mattePlastic: { roughness: 0.74, metalness: 0.02, flatShading: true },
  glossyPlastic: { roughness: 0.32, metalness: 0.04, flatShading: true },
  fabric: { roughness: 0.95, metalness: 0.0, flatShading: true },
  ceramic: { roughness: 0.38, metalness: 0.02, flatShading: true },
  stone: { roughness: 0.84, metalness: 0.0, flatShading: true },
  leather: { roughness: 0.64, metalness: 0.0, flatShading: true },
  paper: { roughness: 0.97, metalness: 0.0, flatShading: true },
  foliage: { roughness: 0.84, metalness: 0.0, flatShading: true },
  soil: { roughness: 0.98, metalness: 0.0, flatShading: true },
  screen: { roughness: 0.28, metalness: 0.06, flatShading: false },
  glass: { roughness: 0.18, metalness: 0.1, flatShading: false },
  frostedGlass: { roughness: 0.48, metalness: 0.02, flatShading: true },
  fur: { roughness: 0.9, metalness: 0.0, flatShading: true },
} satisfies Record<VoxelMaterial, { roughness: number; metalness: number; flatShading: boolean }>;

const sharedMaterials = new Map<string, MeshStandardMaterial>();

export function getSharedVoxelSurface(surface: VoxelMaterial, primitive: VoxelPrimitive) {
  const key = `${surface}:${primitive}`;
  let material = sharedMaterials.get(key);
  if (!material) {
    material = new MeshStandardMaterial(voxelMaterialPresets[surface]);
    if (isSoftBox(primitive)) softenInstances(material, primitive);
    sharedMaterials.set(key, material);
  }
  return material;
}
