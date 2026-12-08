import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../../kernel/types/voxel';
import { buildSteppedPot, deriveToneRamp, voxelBox as box } from '../../engine/voxelStyle';
import type { AssetPackModule } from '../assetTypes';

export const seasonalAssetPack: AssetPackModule = {
  packId: 'seasonal',
  modelIds: ['seasonal_lantern', 'seasonal_tree', 'seasonal_banner'],
  buildModel(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null {
    const { primary, secondary, accent } = palette;
    const p = deriveToneRamp(primary);
    const s = deriveToneRamp(secondary);
    const a = deriveToneRamp(accent);

    switch (baseModel) {
      case 'seasonal_lantern':
        return [
          box(0, 0.024, 0, 0.032, 0.048, 0.032, a.shadow, { primitive: 'chamfer', material: 'fabric' }),
          box(0, 0.052, 0, 0.044, 0.016, 0.044, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.072, 0, 0.104, 0.024, 0.104, s.base, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.088, 0, 0.128, 0.014, 0.128, s.light, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.168, 0, 0.154, 0.148, 0.154, p.base, { primitive: 'bevel', material: 'frostedGlass' }),
          box(0, 0.168, 0, 0.166, 0.112, 0.132, p.light, { primitive: 'chamfer', material: 'frostedGlass' }),
          box(0, 0.168, 0, 0.132, 0.112, 0.166, p.light, { primitive: 'chamfer', material: 'frostedGlass' }),
          ...[-0.078, 0.078].flatMap((x) =>
            [-0.078, 0.078].map((z) =>
              box(x, 0.168, z, 0.016, 0.152, 0.016, s.shadow, { primitive: 'box', material: 'walnut' }),
            ),
          ),
          box(0, 0.168, 0, 0.176, 0.026, 0.176, a.base, { primitive: 'chamfer', material: 'paper' }),
          box(0, 0.248, 0, 0.128, 0.014, 0.128, s.light, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.264, 0, 0.104, 0.024, 0.104, s.base, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.286, 0, 0.052, 0.02, 0.052, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.308, 0, 0.022, 0.03, 0.022, a.base, { primitive: 'box', material: 'brushedMetal' }),
        ];

      case 'seasonal_tree':
        return [
          ...buildSteppedPot({ width: 0.165, height: 0.112, color: secondary, material: 'ceramic', pebbles: false }),
          box(0, 0.16, 0, 0.052, 0.11, 0.052, '#6b492f', { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.222, 0, 0.236, 0.058, 0.236, p.shadow, { primitive: 'bevel', material: 'foliage' }),
          box(0, 0.232, 0, 0.202, 0.056, 0.202, p.base, { primitive: 'bevel', material: 'foliage', rotY: Math.PI / 4 }),
          box(0, 0.288, 0, 0.184, 0.054, 0.184, p.base, { primitive: 'bevel', material: 'foliage' }),
          box(0, 0.296, 0, 0.156, 0.052, 0.156, p.light, {
            primitive: 'bevel',
            material: 'foliage',
            rotY: Math.PI / 4,
          }),
          box(0, 0.348, 0, 0.132, 0.05, 0.132, p.light, { primitive: 'bevel', material: 'foliage' }),
          box(0, 0.398, 0, 0.082, 0.044, 0.082, p.highlight, { primitive: 'bevel', material: 'foliage' }),
          box(-0.098, 0.226, 0.092, 0.032, 0.032, 0.032, a.base, { primitive: 'chamfer', material: 'glossyPlastic' }),
          box(0.096, 0.226, -0.082, 0.032, 0.032, 0.032, a.highlight, {
            primitive: 'chamfer',
            material: 'glossyPlastic',
          }),
          box(0.084, 0.292, 0.072, 0.028, 0.028, 0.028, a.light, { primitive: 'chamfer', material: 'glossyPlastic' }),
          box(-0.076, 0.294, -0.068, 0.028, 0.028, 0.028, a.base, { primitive: 'chamfer', material: 'glossyPlastic' }),
          box(-0.052, 0.352, 0.054, 0.026, 0.026, 0.026, a.highlight, {
            primitive: 'chamfer',
            material: 'glossyPlastic',
          }),
          box(0, 0.448, 0, 0.052, 0.022, 0.024, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.448, 0, 0.022, 0.052, 0.024, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
        ];

      case 'seasonal_banner':
        return [
          ...[-0.094, 0.094].flatMap((x) => [
            box(x, 0.01, 0, 0.064, 0.02, 0.086, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
            box(x, 0.025, 0, 0.044, 0.012, 0.056, s.base, { primitive: 'chamfer', material: 'oak' }),
            box(x, 0.168, 0, 0.02, 0.278, 0.02, s.base, { primitive: 'chamfer', material: 'oak' }),
            box(x, 0.314, 0, 0.03, 0.022, 0.03, a.highlight, { primitive: 'chamfer', material: 'brushedMetal' }),
          ]),
          box(0, 0.284, 0, 0.228, 0.018, 0.024, s.light, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.148, 0, 0.208, 0.016, 0.022, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.216, 0, 0.172, 0.124, 0.018, p.base, { primitive: 'bevel', material: 'fabric' }),
          box(0, 0.268, 0, 0.176, 0.016, 0.024, a.base, { primitive: 'chamfer', material: 'fabric' }),
          box(0, 0.164, 0, 0.176, 0.016, 0.024, a.mid, { primitive: 'chamfer', material: 'fabric' }),
          box(0, 0.216, 0.011, 0.046, 0.046, 0.008, a.highlight, {
            primitive: 'chamfer',
            material: 'fabric',
            rotZ: Math.PI / 4,
          }),
          box(0, 0.216, -0.011, 0.046, 0.046, 0.008, a.highlight, {
            primitive: 'chamfer',
            material: 'fabric',
            rotZ: Math.PI / 4,
          }),
          box(-0.076, 0.128, 0, 0.016, 0.026, 0.016, a.base, { primitive: 'box', material: 'fabric', detail: true }),
          box(0.076, 0.128, 0, 0.016, 0.026, 0.016, a.base, { primitive: 'box', material: 'fabric', detail: true }),
        ];

      default:
        return null;
    }
  },
};
