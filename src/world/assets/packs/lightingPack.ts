import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../../kernel/types/voxel';
import { deriveToneRamp, voxelBox as box } from '../../engine/voxelStyle';
import type { AssetPackModule } from '../assetTypes';

export const lightingAssetPack: AssetPackModule = {
  packId: 'lighting',
  modelIds: ['lamp_modern', 'lamp_retro'],
  buildModel(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null {
    const { primary, secondary, accent } = palette;
    const p = deriveToneRamp(primary);
    const s = deriveToneRamp(secondary);
    const a = deriveToneRamp(accent);

    switch (baseModel) {
      case 'lamp_modern':
        return [
          box(0, 0.006, 0, 0.146, 0.012, 0.146, s.shadow, { primitive: 'chamfer', material: 'mattePlastic' }),
          box(0, 0.02, 0, 0.132, 0.02, 0.132, s.base, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.033, -0.02, 0.058, 0.012, 0.058, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.036, 0.034, 0.034, 0.018, 0.01, 0.022, a.base, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          box(0, 0.108, -0.032, 0.022, 0.15, 0.022, s.mid, {
            primitive: 'chamfer',
            material: 'powderCoat',
            rotX: -0.14,
          }),
          box(0, 0.184, -0.042, 0.032, 0.028, 0.032, '#c8a978', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.238, -0.012, 0.02, 0.125, 0.02, s.base, {
            primitive: 'chamfer',
            material: 'powderCoat',
            rotX: 0.48,
          }),
          box(0, 0.284, 0.034, 0.028, 0.024, 0.028, '#c8a978', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.278, 0.085, 0.118, 0.014, 0.068, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.262, 0.085, 0.142, 0.026, 0.084, p.base, { primitive: 'bevel', material: 'powderCoat' }),
          box(0, 0.249, 0.085, 0.136, 0.008, 0.078, p.shadow, { primitive: 'box', material: 'powderCoat' }),
          box(0, 0.244, 0.085, 0.108, 0.01, 0.056, a.highlight, { primitive: 'box', material: 'frostedGlass' }),
          ...[-0.032, 0, 0.032].map((vx) =>
            box(vx, 0.287, 0.085, 0.014, 0.005, 0.036, s.shadow, {
              primitive: 'box',
              material: 'brushedMetal',
              detail: true,
            }),
          ),
        ];

      case 'lamp_retro':
        return [
          box(0, 0.012, 0, 0.132, 0.024, 0.132, s.shadow, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.034, 0, 0.106, 0.022, 0.106, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.054, 0, 0.068, 0.02, 0.068, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.108, 0, 0.038, 0.095, 0.038, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.104, 0, 0.054, 0.02, 0.054, a.base, { primitive: 'chamfer', material: 'ceramic' }),
          box(0, 0.158, 0, 0.044, 0.024, 0.044, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.044, 0.142, 0.022, 0.008, 0.044, 0.008, s.light, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          box(0.044, 0.118, 0.022, 0.015, 0.015, 0.015, a.highlight, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          box(0, 0.172, 0, 0.174, 0.014, 0.174, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.212, 0, 0.168, 0.072, 0.168, p.base, { primitive: 'bevel', material: 'fabric' }),
          box(0, 0.256, 0, 0.152, 0.032, 0.152, p.light, { primitive: 'chamfer', material: 'fabric' }),
          ...[-0.048, 0, 0.048].flatMap((offset) => [
            box(offset, 0.218, 0.086, 0.014, 0.078, 0.008, p.mid, {
              primitive: 'box',
              material: 'fabric',
              detail: true,
            }),
            box(offset, 0.218, -0.086, 0.014, 0.078, 0.008, p.shadow, {
              primitive: 'box',
              material: 'fabric',
              detail: true,
            }),
          ]),
          box(0, 0.17, 0, 0.144, 0.012, 0.144, a.highlight, { primitive: 'box', material: 'frostedGlass' }),
          box(0, 0.276, 0, 0.156, 0.012, 0.156, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.292, 0, 0.038, 0.022, 0.038, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.308, 0, 0.022, 0.014, 0.022, a.highlight, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
        ];

      default:
        return null;
    }
  },
};
