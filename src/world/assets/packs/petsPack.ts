import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../../kernel/types/voxel';
import { buildPetRigParts, flattenPetRig } from '../../engine/petVoxelRecipes';
import type { AssetPackModule } from '../assetTypes';

export const petsAssetPack: AssetPackModule = {
  packId: 'pets',
  modelIds: ['pet_corgi', 'pet_cat', 'pet_shiba', 'pet_duck'],
  buildModel(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null {
    switch (baseModel) {
      case 'pet_corgi':
      case 'pet_cat':
      case 'pet_shiba':
      case 'pet_duck':
        return flattenPetRig(buildPetRigParts(baseModel, palette));
      default:
        return null;
    }
  },
};
