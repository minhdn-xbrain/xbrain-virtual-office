import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../../kernel/types/voxel';
import {
  buildFoliageCluster,
  buildRectangularTray,
  buildSteppedPot,
  deriveToneRamp,
  shadeHex,
  voxelBox as box,
} from '../../engine/voxelStyle';
import type { AssetPackModule } from '../assetTypes';

export const plantsAssetPack: AssetPackModule = {
  packId: 'plants',
  modelIds: ['plant_cactus', 'plant_bonsai', 'plant_monstera', 'living_plant'],
  buildModel(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null {
    const { primary, secondary, accent } = palette;
    const p = deriveToneRamp(primary);
    const a = deriveToneRamp(accent);

    switch (baseModel) {
      case 'plant_cactus':
        return [
          ...buildSteppedPot({ width: 0.138, height: 0.095, color: secondary, material: 'ceramic' }),
          box(0, 0.18, 0, 0.064, 0.17, 0.064, p.base, { primitive: 'bevel', material: 'foliage' }),
          box(0, 0.182, 0, 0.074, 0.154, 0.03, p.light, { primitive: 'chamfer', material: 'foliage' }),
          box(0, 0.182, 0, 0.03, 0.154, 0.074, p.mid, { primitive: 'chamfer', material: 'foliage' }),
          box(0, 0.268, 0, 0.052, 0.02, 0.052, p.highlight, { primitive: 'bevel', material: 'foliage' }),
          box(-0.052, 0.172, 0, 0.044, 0.032, 0.034, p.mid, { primitive: 'chamfer', material: 'foliage' }),
          box(-0.074, 0.212, 0, 0.036, 0.088, 0.036, p.base, { primitive: 'bevel', material: 'foliage' }),
          box(-0.074, 0.214, 0, 0.042, 0.072, 0.018, p.light, { primitive: 'box', material: 'foliage', detail: true }),
          box(-0.074, 0.258, 0, 0.028, 0.014, 0.028, p.highlight, { primitive: 'bevel', material: 'foliage' }),
          box(0.05, 0.152, 0.004, 0.04, 0.03, 0.032, p.shadow, { primitive: 'chamfer', material: 'foliage' }),
          box(0.07, 0.188, 0.004, 0.034, 0.072, 0.034, p.base, { primitive: 'bevel', material: 'foliage' }),
          box(0.07, 0.226, 0.004, 0.026, 0.012, 0.026, p.light, { primitive: 'bevel', material: 'foliage' }),
          box(0.018, 0.118, 0.042, 0.026, 0.044, 0.026, p.light, {
            primitive: 'bevel',
            material: 'foliage',
            detail: true,
          }),
          box(0, 0.284, 0, 0.036, 0.016, 0.022, a.base, { primitive: 'chamfer', material: 'foliage' }),
          box(0, 0.284, 0, 0.022, 0.016, 0.036, a.light, { primitive: 'chamfer', material: 'foliage' }),
          box(0, 0.293, 0, 0.016, 0.012, 0.016, a.highlight, { primitive: 'box', material: 'foliage', detail: true }),
        ];

      case 'plant_bonsai':
        return [
          ...buildRectangularTray({ width: 0.205, height: 0.066, depth: 0.138, color: secondary }),
          box(-0.048, 0.07, 0.02, 0.048, 0.012, 0.036, p.shadow, {
            primitive: 'box',
            material: 'foliage',
            detail: true,
          }),
          box(0.052, 0.07, -0.018, 0.042, 0.012, 0.034, p.mid, { primitive: 'box', material: 'foliage', detail: true }),
          box(-0.024, 0.078, 0.002, 0.05, 0.022, 0.044, a.shadow, { primitive: 'chamfer', material: 'walnut' }),
          box(-0.022, 0.114, 0, 0.034, 0.062, 0.034, a.base, { primitive: 'chamfer', material: 'walnut' }),
          box(-0.004, 0.156, -0.004, 0.032, 0.054, 0.03, a.light, { primitive: 'chamfer', material: 'walnut' }),
          box(0.018, 0.194, -0.006, 0.026, 0.052, 0.026, a.base, { primitive: 'chamfer', material: 'walnut' }),
          box(-0.052, 0.15, 0.01, 0.056, 0.02, 0.022, a.mid, { primitive: 'chamfer', material: 'walnut' }),
          box(-0.074, 0.168, 0.014, 0.022, 0.03, 0.02, a.light, { primitive: 'box', material: 'walnut' }),
          box(0.052, 0.184, 0.006, 0.048, 0.018, 0.02, a.mid, { primitive: 'chamfer', material: 'walnut' }),
          ...buildFoliageCluster({
            x: -0.076,
            y: 0.196,
            z: 0.016,
            rx: 0.088,
            ry: 0.048,
            rz: 0.076,
            baseColor: p.mid,
            rotY: 0.12,
          }),
          ...buildFoliageCluster({
            x: 0.068,
            y: 0.214,
            z: 0.008,
            rx: 0.078,
            ry: 0.044,
            rz: 0.07,
            baseColor: p.base,
            rotY: -0.18,
          }),
          ...buildFoliageCluster({
            x: 0.012,
            y: 0.252,
            z: -0.008,
            rx: 0.118,
            ry: 0.058,
            rz: 0.096,
            baseColor: p.light,
            rotY: 0.06,
          }),
        ];

      case 'plant_monstera': {
        const leaf = (
          x: number,
          y: number,
          z: number,
          w: number,
          d: number,
          rotY: number,
          rotZ: number,
          color: string,
          veinColor: string,
        ): VoxelBoxSpecData[] => [
          box(x, y, z, w, 0.016, d * 0.56, color, { primitive: 'chamfer', material: 'foliage', rotY, rotZ }),
          box(
            x + Math.cos(rotY) * w * 0.18,
            y + 0.005,
            z - Math.sin(rotY) * w * 0.18,
            w * 0.64,
            0.015,
            d * 0.86,
            shadeHex(color, 0.08),
            {
              primitive: 'chamfer',
              material: 'foliage',
              rotY,
              rotZ,
            },
          ),
          box(x, y + 0.009, z, w * 0.78, 0.008, 0.012, veinColor, {
            primitive: 'box',
            material: 'foliage',
            rotY,
            rotZ,
            detail: true,
          }),
        ];

        return [
          ...buildSteppedPot({ width: 0.145, height: 0.112, color: secondary, material: 'ceramic' }),
          box(-0.008, 0.175, -0.012, 0.022, 0.13, 0.022, '#7d6348', { primitive: 'chamfer', material: 'oak' }),
          box(-0.028, 0.165, 0.014, 0.016, 0.11, 0.016, a.base, { primitive: 'box', material: 'foliage', rotZ: 0.28 }),
          box(0.032, 0.172, -0.01, 0.016, 0.125, 0.016, a.mid, { primitive: 'box', material: 'foliage', rotZ: -0.26 }),
          box(0.004, 0.19, -0.026, 0.016, 0.15, 0.016, a.base, { primitive: 'box', material: 'foliage', rotX: -0.18 }),
          box(0.012, 0.155, 0.036, 0.015, 0.095, 0.015, a.light, { primitive: 'box', material: 'foliage', rotX: 0.32 }),
          ...leaf(-0.068, 0.214, 0.032, 0.096, 0.082, 0.34, 0.28, p.base, p.highlight),
          ...leaf(0.072, 0.232, -0.018, 0.102, 0.086, -0.38, -0.26, p.light, p.highlight),
          ...leaf(0.002, 0.272, -0.044, 0.108, 0.092, 0.14, 0.08, p.highlight, p.light),
          ...leaf(0.018, 0.194, 0.072, 0.086, 0.074, -0.22, -0.14, p.mid, p.light),
          ...leaf(-0.056, 0.254, -0.032, 0.08, 0.068, 0.62, 0.22, p.shadow, p.base),
        ];
      }

      case 'living_plant':
        return [
          ...buildSteppedPot({ width: 0.146, height: 0.094, color: secondary, material: 'ceramic' }),
          box(0, 0.118, 0, 0.02, 0.054, 0.02, p.shadow, { primitive: 'chamfer', material: 'foliage' }),
          box(-0.024, 0.144, 0.008, 0.042, 0.018, 0.032, p.base, {
            primitive: 'bevel',
            material: 'foliage',
            rotZ: 0.34,
            rotY: 0.2,
          }),
          box(0.024, 0.15, -0.008, 0.044, 0.018, 0.032, a.light, {
            primitive: 'bevel',
            material: 'foliage',
            rotZ: -0.32,
            rotY: -0.22,
          }),
          box(0, 0.16, 0, 0.024, 0.022, 0.024, a.highlight, { primitive: 'bevel', material: 'foliage', detail: true }),
        ];

      default:
        return null;
    }
  },
};
