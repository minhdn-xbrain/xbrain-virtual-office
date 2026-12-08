import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../../kernel/types/voxel';
import { buildRectFrameZ, deriveToneRamp, voxelBox as box } from '../../engine/voxelStyle';
import type { AssetPackModule } from '../assetTypes';

export const electronicsAssetPack: AssetPackModule = {
  packId: 'electronics',
  modelIds: ['mini_fan', 'digital_clock', 'aquarium', 'desk_radio', 'mini_speaker'],
  buildModel(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null {
    const { primary, secondary, accent } = palette;
    const p = deriveToneRamp(primary);
    const s = deriveToneRamp(secondary);
    const a = deriveToneRamp(accent);

    switch (baseModel) {
      case 'mini_fan':
        return [
          box(0, 0.01, 0, 0.184, 0.02, 0.146, s.shadow, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.028, -0.004, 0.164, 0.022, 0.128, s.base, { primitive: 'chamfer', material: 'powderCoat' }),
          box(-0.034, 0.041, 0.034, 0.02, 0.01, 0.018, a.shadow, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
          box(0, 0.041, 0.034, 0.02, 0.01, 0.018, a.base, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
          box(0.034, 0.041, 0.034, 0.02, 0.01, 0.018, a.highlight, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
          box(0, 0.098, -0.022, 0.034, 0.126, 0.034, s.mid, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.155, -0.022, 0.044, 0.024, 0.044, s.light, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.19, -0.028, 0.072, 0.072, 0.056, p.shadow, { primitive: 'bevel', material: 'powderCoat' }),
          box(0, 0.19, -0.058, 0.048, 0.048, 0.014, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.19, 0.004, 0.156, 0.012, 0.008, s.mid, { primitive: 'box', material: 'brushedMetal' }),
          box(0, 0.19, 0.004, 0.012, 0.156, 0.008, s.mid, { primitive: 'box', material: 'brushedMetal' }),
          box(0, 0.276, 0.02, 0.088, 0.015, 0.048, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.104, 0.02, 0.088, 0.015, 0.048, p.shadow, { primitive: 'chamfer', material: 'powderCoat' }),
          box(-0.086, 0.19, 0.02, 0.015, 0.088, 0.048, p.base, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0.086, 0.19, 0.02, 0.015, 0.088, 0.048, p.mid, { primitive: 'chamfer', material: 'powderCoat' }),
          box(-0.062, 0.252, 0.02, 0.068, 0.015, 0.046, p.light, {
            primitive: 'chamfer',
            material: 'powderCoat',
            rotZ: Math.PI / 4,
          }),
          box(0.062, 0.252, 0.02, 0.068, 0.015, 0.046, p.base, {
            primitive: 'chamfer',
            material: 'powderCoat',
            rotZ: -Math.PI / 4,
          }),
          box(-0.062, 0.128, 0.02, 0.068, 0.015, 0.046, p.mid, {
            primitive: 'chamfer',
            material: 'powderCoat',
            rotZ: -Math.PI / 4,
          }),
          box(0.062, 0.128, 0.02, 0.068, 0.015, 0.046, p.shadow, {
            primitive: 'chamfer',
            material: 'powderCoat',
            rotZ: Math.PI / 4,
          }),
          box(0, 0.19, 0.036, 0.034, 0.034, 0.014, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.19, 0.044, 0.018, 0.018, 0.006, a.highlight, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
        ];

      case 'digital_clock':
        return [
          box(-0.082, 0.007, 0, 0.042, 0.014, 0.072, s.deep, { primitive: 'box', material: 'mattePlastic' }),
          box(0.082, 0.007, 0, 0.042, 0.014, 0.072, s.deep, { primitive: 'box', material: 'mattePlastic' }),
          box(0, 0.068, -0.002, 0.244, 0.116, 0.094, s.base, { primitive: 'bevel', material: 'oak' }),
          box(0, 0.128, -0.002, 0.236, 0.012, 0.088, s.light, { primitive: 'chamfer', material: 'oak' }),
          box(-0.124, 0.068, -0.002, 0.008, 0.072, 0.052, s.shadow, {
            primitive: 'box',
            material: 'walnut',
            detail: true,
          }),
          box(0.124, 0.068, -0.002, 0.008, 0.072, 0.052, s.shadow, {
            primitive: 'box',
            material: 'walnut',
            detail: true,
          }),
          ...buildRectFrameZ(0, 0.066, 0.05, 0.222, 0.104, 0.014, 0.012, s.mid, 'walnut', 'chamfer'),
          box(0, 0.066, 0.048, 0.198, 0.082, 0.008, p.deep, { primitive: 'box', material: 'screen' }),
          box(0, 0.138, 0.004, 0.076, 0.014, 0.032, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(-0.068, 0.137, 0.004, 0.022, 0.011, 0.022, s.shadow, {
            primitive: 'box',
            material: 'mattePlastic',
            detail: true,
          }),
          box(0.068, 0.137, 0.004, 0.022, 0.011, 0.022, s.shadow, {
            primitive: 'box',
            material: 'mattePlastic',
            detail: true,
          }),
        ];

      case 'aquarium':
        return [
          box(0, 0.009, 0, 0.292, 0.018, 0.182, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.028, 0, 0.28, 0.024, 0.17, s.base, { primitive: 'chamfer', material: 'oak' }),
          box(0, 0.042, 0, 0.286, 0.008, 0.176, p.shadow, { primitive: 'box', material: 'powderCoat' }),
          ...[-0.134, 0.134].flatMap((x) =>
            [-0.079, 0.079].map((z) =>
              box(x, 0.134, z, 0.014, 0.196, 0.014, p.base, { primitive: 'chamfer', material: 'powderCoat' }),
            ),
          ),
          box(0, 0.23, 0, 0.286, 0.018, 0.176, p.base, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.244, 0, 0.262, 0.014, 0.152, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0.07, 0.252, 0.02, 0.068, 0.006, 0.048, s.light, {
            primitive: 'box',
            material: 'mattePlastic',
            detail: true,
          }),
          box(0, 0.219, 0, 0.2, 0.008, 0.026, '#e8f7ff', { primitive: 'box', material: 'frostedGlass' }),
          box(0, 0.052, 0, 0.252, 0.02, 0.142, '#d8bc8b', { primitive: 'box', material: 'soil' }),
          box(-0.075, 0.064, -0.028, 0.072, 0.014, 0.056, '#c7a774', { primitive: 'chamfer', material: 'soil' }),
          box(0.088, 0.066, -0.036, 0.046, 0.024, 0.042, '#82878c', { primitive: 'chamfer', material: 'stone' }),
          box(0.056, 0.062, -0.048, 0.028, 0.018, 0.028, '#9ca0a4', {
            primitive: 'box',
            material: 'stone',
            detail: true,
          }),
          box(-0.098, 0.092, -0.042, 0.018, 0.068, 0.018, '#7a593f', {
            primitive: 'chamfer',
            material: 'walnut',
            rotZ: -0.22,
          }),
          box(-0.086, 0.114, -0.044, 0.034, 0.014, 0.016, '#8b684b', {
            primitive: 'box',
            material: 'walnut',
            rotZ: 0.35,
          }),
          box(-0.104, 0.106, 0.028, 0.016, 0.088, 0.016, '#5ea16d', { primitive: 'box', material: 'foliage' }),
          box(-0.092, 0.132, 0.024, 0.028, 0.018, 0.016, '#7ac489', {
            primitive: 'box',
            material: 'foliage',
            rotZ: 0.32,
          }),
          box(-0.108, 0.118, 0.036, 0.024, 0.016, 0.014, '#4c8859', {
            primitive: 'box',
            material: 'foliage',
            rotZ: -0.28,
          }),
          box(0.098, 0.1, -0.032, 0.018, 0.064, 0.018, a.base, { primitive: 'chamfer', material: 'foliage' }),
          box(0.106, 0.124, -0.026, 0.026, 0.026, 0.022, a.light, { primitive: 'box', material: 'foliage' }),
          box(0.086, 0.116, -0.04, 0.02, 0.024, 0.018, a.shadow, {
            primitive: 'box',
            material: 'foliage',
            detail: true,
          }),
        ];

      case 'desk_radio':
        return [
          ...[-0.088, 0.088].flatMap((x) =>
            [-0.036, 0.036].map((z) =>
              box(x, 0.007, z, 0.026, 0.014, 0.024, p.deep, { primitive: 'box', material: 'mattePlastic' }),
            ),
          ),
          box(0, 0.08, 0, 0.242, 0.136, 0.112, p.base, { primitive: 'bevel', material: 'paintedWood' }),
          box(0, 0.148, 0, 0.234, 0.012, 0.104, p.light, { primitive: 'chamfer', material: 'paintedWood' }),
          box(0, 0.08, 0.056, 0.222, 0.118, 0.008, s.highlight, { primitive: 'chamfer', material: 'mattePlastic' }),
          ...buildRectFrameZ(-0.058, 0.08, 0.062, 0.092, 0.098, 0.009, 0.008, p.shadow, 'walnut', 'box'),
          box(-0.058, 0.08, 0.059, 0.078, 0.084, 0.006, s.shadow, { primitive: 'box', material: 'fabric' }),
          ...[-0.028, -0.01, 0.008, 0.026].map((dy) =>
            box(-0.058, 0.08 + dy, 0.063, 0.074, 0.006, 0.006, s.light, {
              primitive: 'box',
              material: 'oak',
              detail: true,
            }),
          ),
          ...buildRectFrameZ(0.043, 0.104, 0.062, 0.092, 0.046, 0.009, 0.01, p.mid, 'walnut', 'box'),
          box(0.043, 0.104, 0.06, 0.076, 0.032, 0.006, '#173836', { primitive: 'box', material: 'screen' }),
          box(0.024, 0.05, 0.064, 0.028, 0.028, 0.016, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.024, 0.05, 0.073, 0.014, 0.014, 0.006, a.highlight, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          box(0.066, 0.05, 0.064, 0.026, 0.026, 0.016, a.mid, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.066, 0.05, 0.073, 0.012, 0.012, 0.006, a.highlight, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          box(-0.076, 0.164, 0, 0.014, 0.024, 0.018, s.mid, { primitive: 'box', material: 'brushedMetal' }),
          box(0.076, 0.164, 0, 0.014, 0.024, 0.018, s.mid, { primitive: 'box', material: 'brushedMetal' }),
          box(0, 0.176, 0, 0.166, 0.013, 0.018, s.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.088, 0.194, -0.034, 0.01, 0.104, 0.01, '#cfd5dc', {
            primitive: 'box',
            material: 'brushedMetal',
            rotZ: -0.3,
          }),
          box(0.104, 0.242, -0.034, 0.016, 0.016, 0.016, a.highlight, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
        ];

      case 'mini_speaker':
        return [
          box(-0.058, 0.007, 0, 0.034, 0.014, 0.078, p.deep, { primitive: 'box', material: 'mattePlastic' }),
          box(0.058, 0.007, 0, 0.034, 0.014, 0.078, p.deep, { primitive: 'box', material: 'mattePlastic' }),
          box(0, 0.076, 0, 0.18, 0.128, 0.098, p.base, { primitive: 'bevel', material: 'mattePlastic' }),
          ...buildRectFrameZ(0, 0.076, 0.05, 0.172, 0.12, 0.01, 0.01, p.light, 'mattePlastic', 'chamfer'),
          box(0, 0.076, 0.048, 0.154, 0.102, 0.006, s.shadow, { primitive: 'box', material: 'fabric' }),
          ...[-0.042, 0.042].flatMap((dx) => [
            box(dx, 0.074, 0.052, 0.062, 0.062, 0.008, s.base, { primitive: 'chamfer', material: 'mattePlastic' }),
            box(dx, 0.074, 0.056, 0.046, 0.046, 0.008, s.deep, { primitive: 'chamfer', material: 'fabric' }),
            box(dx, 0.074, 0.061, 0.022, 0.022, 0.008, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          ]),
          box(0, 0.144, 0, 0.132, 0.01, 0.046, a.mid, { primitive: 'chamfer', material: 'brushedMetal' }),
          ...[-0.032, 0, 0.032].map((bx, idx) =>
            box(bx, 0.151, 0, 0.018, 0.007, 0.018, idx === 1 ? a.highlight : p.light, {
              primitive: 'box',
              material: 'glossyPlastic',
              detail: true,
            }),
          ),
          box(0.066, 0.112, 0.053, 0.012, 0.008, 0.006, '#8ee6b2', {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
        ];

      default:
        return null;
    }
  },
};
