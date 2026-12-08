import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../kernel/types/voxel';

export const ALL_ASSET_PACK_IDS = ['plants', 'lighting', 'electronics', 'decor', 'pets', 'seasonal'] as const;
export type AssetPackId = (typeof ALL_ASSET_PACK_IDS)[number];

export interface AssetDefinition {
  readonly id: VoxelBaseModelId;
  readonly packId: AssetPackId;
  readonly displayLabel: string;
  readonly boundingSize: readonly [number, number, number];
  readonly defaultFinish?: Pick<VoxelBoxSpecData, 'primitive' | 'material'>;
  readonly supportsEnhancement: boolean;
}

export interface AssetPackModule {
  readonly packId: AssetPackId;
  readonly modelIds: readonly VoxelBaseModelId[];
  buildModel(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null;
}

export interface AssetRegistryStats {
  readonly loadedPacks: readonly AssetPackId[];
  readonly cachedVariants: number;
  readonly definitionCount: number;
}
