import type { VoxelBaseModelId, VoxelBoxSpecData, VoxelModelPalette } from '../../../kernel/types/voxel';
import { buildRectFrameZ, deriveToneRamp, mixHex, voxelBox as box } from '../../engine/voxelStyle';
import type { AssetPackModule } from '../assetTypes';

export const decorAssetPack: AssetPackModule = {
  packId: 'decor',
  modelIds: ['figure_robot', 'figure_cat', 'mug_artisan', 'book_stack', 'photo_frame', 'globe', 'gift_box'],
  buildModel(baseModel: VoxelBaseModelId, palette: VoxelModelPalette): VoxelBoxSpecData[] | null {
    const { primary, secondary, accent } = palette;
    const p = deriveToneRamp(primary);
    const s = deriveToneRamp(secondary);
    const a = deriveToneRamp(accent);

    switch (baseModel) {
      case 'figure_robot':
        return [
          box(0, 0.008, 0, 0.132, 0.016, 0.112, s.deep, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.021, 0, 0.118, 0.012, 0.098, s.base, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.016, 0.053, 0.046, 0.01, 0.008, a.base, {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          ...[-0.03, 0.03].flatMap((x) => [
            box(x, 0.036, 0.008, 0.038, 0.018, 0.054, s.shadow, { primitive: 'chamfer', material: 'powderCoat' }),
            box(x, 0.066, 0, 0.03, 0.044, 0.034, s.mid, { primitive: 'chamfer', material: 'powderCoat' }),
            box(x, 0.068, 0.019, 0.022, 0.014, 0.008, a.mid, {
              primitive: 'box',
              material: 'brushedMetal',
              detail: true,
            }),
          ]),
          box(0, 0.094, 0, 0.092, 0.018, 0.058, s.shadow, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.144, 0, 0.11, 0.088, 0.07, p.base, { primitive: 'bevel', material: 'powderCoat' }),
          box(0, 0.184, 0, 0.096, 0.014, 0.062, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
          box(0, 0.146, -0.042, 0.076, 0.062, 0.022, s.mid, { primitive: 'chamfer', material: 'powderCoat' }),
          ...buildRectFrameZ(0, 0.148, 0.037, 0.068, 0.048, 0.008, 0.008, s.base, 'brushedMetal', 'box'),
          box(0, 0.148, 0.036, 0.052, 0.032, 0.006, '#1a2733', { primitive: 'box', material: 'screen' }),
          box(-0.014, 0.148, 0.041, 0.014, 0.014, 0.006, a.highlight, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
          box(0.012, 0.152, 0.041, 0.018, 0.006, 0.006, a.base, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
          box(0.012, 0.141, 0.041, 0.012, 0.006, 0.006, p.highlight, {
            primitive: 'box',
            material: 'glossyPlastic',
            detail: true,
          }),
          ...[-1, 1].flatMap((side) => [
            box(side * 0.072, 0.17, 0, 0.034, 0.03, 0.04, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
            box(side * 0.076, 0.132, 0.004, 0.026, 0.052, 0.028, s.base, {
              primitive: 'chamfer',
              material: 'brushedMetal',
            }),
            box(side * 0.076, 0.1, 0.012, 0.028, 0.022, 0.03, s.shadow, { primitive: 'box', material: 'powderCoat' }),
          ]),
          box(0, 0.194, 0, 0.042, 0.016, 0.042, s.shadow, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.236, 0, 0.098, 0.076, 0.082, p.base, { primitive: 'bevel', material: 'powderCoat' }),
          box(0, 0.275, 0, 0.082, 0.01, 0.068, p.light, { primitive: 'chamfer', material: 'powderCoat' }),
          box(-0.054, 0.236, 0, 0.014, 0.032, 0.032, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.054, 0.236, 0, 0.014, 0.032, 0.032, a.base, { primitive: 'chamfer', material: 'brushedMetal' }),
          ...buildRectFrameZ(0, 0.236, 0.043, 0.08, 0.044, 0.007, 0.008, s.base, 'brushedMetal', 'box'),
          box(0, 0.236, 0.041, 0.068, 0.032, 0.006, '#15202b', { primitive: 'box', material: 'screen' }),
          box(-0.018, 0.238, 0.045, 0.015, 0.015, 0.005, a.highlight, { primitive: 'box', material: 'glossyPlastic' }),
          box(0.018, 0.238, 0.045, 0.015, 0.015, 0.005, a.highlight, { primitive: 'box', material: 'glossyPlastic' }),
          box(0, 0.292, 0, 0.012, 0.03, 0.012, s.light, { primitive: 'box', material: 'brushedMetal' }),
          box(0, 0.312, 0, 0.022, 0.022, 0.022, a.highlight, { primitive: 'chamfer', material: 'glossyPlastic' }),
        ];

      case 'figure_cat':
        return [
          box(0, 0.012, 0, 0.142, 0.024, 0.142, s.shadow, { primitive: 'chamfer', material: 'fabric' }),
          box(0, 0.028, 0, 0.132, 0.014, 0.132, s.base, { primitive: 'bevel', material: 'fabric' }),
          ...[-0.068, 0.068].flatMap((x) =>
            [-0.068, 0.068].map((z) =>
              box(x, 0.012, z, 0.016, 0.012, 0.016, a.base, { primitive: 'box', material: 'fabric', detail: true }),
            ),
          ),
          box(0, 0.088, -0.002, 0.098, 0.106, 0.088, p.base, { primitive: 'bevel', material: 'ceramic' }),
          box(0, 0.078, 0.038, 0.066, 0.076, 0.02, p.highlight, { primitive: 'chamfer', material: 'ceramic' }),
          box(-0.044, 0.056, 0.016, 0.032, 0.04, 0.046, p.light, { primitive: 'chamfer', material: 'ceramic' }),
          box(0.044, 0.056, 0.016, 0.032, 0.04, 0.046, p.light, { primitive: 'chamfer', material: 'ceramic' }),
          box(0, 0.062, -0.054, 0.028, 0.058, 0.026, p.mid, {
            primitive: 'chamfer',
            material: 'ceramic',
            rotX: -0.25,
          }),
          box(-0.014, 0.082, 0.052, 0.036, 0.046, 0.012, '#e2b64c', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(-0.014, 0.082, 0.059, 0.02, 0.028, 0.004, '#f5d47a', {
            primitive: 'box',
            material: 'brushedMetal',
            detail: true,
          }),
          box(0.056, 0.132, 0.02, 0.03, 0.062, 0.03, p.light, { primitive: 'bevel', material: 'ceramic', rotZ: -0.2 }),
          box(0.062, 0.164, 0.026, 0.032, 0.024, 0.028, p.highlight, { primitive: 'chamfer', material: 'ceramic' }),
          box(-0.036, 0.084, 0.046, 0.026, 0.026, 0.028, p.light, { primitive: 'chamfer', material: 'ceramic' }),
          box(0, 0.14, 0.006, 0.094, 0.018, 0.088, a.base, { primitive: 'chamfer', material: 'fabric' }),
          box(0, 0.13, 0.052, 0.024, 0.024, 0.022, '#e8be52', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.184, 0.004, 0.096, 0.076, 0.084, p.base, { primitive: 'bevel', material: 'ceramic' }),
          box(-0.038, 0.172, 0.022, 0.032, 0.034, 0.054, p.light, { primitive: 'chamfer', material: 'ceramic' }),
          box(0.038, 0.172, 0.022, 0.032, 0.034, 0.054, p.light, { primitive: 'chamfer', material: 'ceramic' }),
          ...[-1, 1].flatMap((side) => [
            box(side * 0.034, 0.228, 0.004, 0.028, 0.026, 0.024, p.base, { primitive: 'chamfer', material: 'ceramic' }),
            box(side * 0.036, 0.244, 0.004, 0.018, 0.016, 0.018, p.light, { primitive: 'box', material: 'ceramic' }),
            box(side * 0.034, 0.228, 0.015, 0.014, 0.018, 0.006, '#e2a3a3', {
              primitive: 'box',
              material: 'ceramic',
              detail: true,
            }),
          ]),
          box(-0.022, 0.19, 0.047, 0.016, 0.014, 0.008, '#1e2229', { primitive: 'box', material: 'glossyPlastic' }),
          box(0.022, 0.19, 0.047, 0.016, 0.014, 0.008, '#1e2229', { primitive: 'box', material: 'glossyPlastic' }),
          box(0, 0.178, 0.049, 0.012, 0.009, 0.008, '#d48686', { primitive: 'box', material: 'ceramic', detail: true }),
          box(-0.044, 0.178, 0.048, 0.018, 0.005, 0.004, '#5a5f69', {
            primitive: 'box',
            material: 'ceramic',
            detail: true,
          }),
          box(0.044, 0.178, 0.048, 0.018, 0.005, 0.004, '#5a5f69', {
            primitive: 'box',
            material: 'ceramic',
            detail: true,
          }),
        ];

      case 'mug_artisan':
        return [
          box(0, 0.007, 0, 0.132, 0.014, 0.132, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.016, 0, 0.118, 0.008, 0.118, s.base, { primitive: 'chamfer', material: 'oak' }),
          box(0, 0.028, 0, 0.082, 0.018, 0.082, '#c8a784', { primitive: 'chamfer', material: 'ceramic' }),
          box(0, 0.076, 0, 0.094, 0.082, 0.094, p.base, { primitive: 'bevel', material: 'ceramic' }),
          box(0, 0.068, 0, 0.098, 0.024, 0.098, a.base, { primitive: 'chamfer', material: 'ceramic' }),
          box(0, 0.121, 0, 0.099, 0.014, 0.099, p.light, { primitive: 'chamfer', material: 'ceramic' }),
          box(0.058, 0.1, 0, 0.032, 0.016, 0.02, p.light, { primitive: 'chamfer', material: 'ceramic' }),
          box(0.058, 0.052, 0, 0.032, 0.016, 0.02, p.shadow, { primitive: 'chamfer', material: 'ceramic' }),
          box(0.072, 0.076, 0, 0.016, 0.056, 0.02, p.base, { primitive: 'chamfer', material: 'ceramic' }),
          box(0, 0.125, 0, 0.078, 0.008, 0.078, '#5a3622', { primitive: 'box', material: 'glossyPlastic' }),
          box(0, 0.13, 0, 0.036, 0.004, 0.03, '#efe0c8', { primitive: 'box', material: 'ceramic', detail: true }),
          box(0.006, 0.131, 0.01, 0.016, 0.004, 0.016, '#f8efe0', {
            primitive: 'box',
            material: 'ceramic',
            detail: true,
          }),
        ];

      case 'book_stack': {
        const book = (
          x: number,
          yBottom: number,
          z: number,
          w: number,
          h: number,
          d: number,
          rotY: number,
          coverHex: string,
          bandHex: string,
          pageHex: string,
        ): VoxelBoxSpecData[] => {
          const c = deriveToneRamp(coverHex);
          const cos = Math.cos(rotY);
          const sin = Math.sin(rotY);
          const at = (
            lx: number,
            ly: number,
            lz: number,
            sx: number,
            sy: number,
            sz: number,
            col: string,
            extra?: Partial<VoxelBoxSpecData>,
          ) =>
            box(x + lx * cos + lz * sin, yBottom + ly, z - lx * sin + lz * cos, sx, sy, sz, col, {
              primitive: 'chamfer',
              material: 'fabric',
              rotY,
              ...extra,
            });
          const coverT = 0.007;
          const pageH = h - coverT * 2;
          return [
            at(0, coverT / 2, 0, w, coverT, d, c.shadow),
            at(0, h - coverT / 2, 0, w, coverT, d, c.light),
            at(-w / 2 + 0.008, h / 2, 0, 0.016, h, d, c.base),
            at(0.006, h / 2, 0, w - 0.018, pageH, d - 0.012, pageHex, { primitive: 'box', material: 'paper' }),
            at(-w / 2 + 0.004, h / 2, -d * 0.28, 0.01, h * 0.86, 0.012, bandHex, {
              primitive: 'box',
              material: 'brushedMetal',
              detail: true,
            }),
            at(-w / 2 + 0.004, h / 2, d * 0.28, 0.01, h * 0.86, 0.012, bandHex, {
              primitive: 'box',
              material: 'brushedMetal',
              detail: true,
            }),
          ];
        };

        return [
          ...book(0, 0, 0, 0.188, 0.042, 0.14, 0, primary, a.highlight, '#f5f0e4'),
          ...book(-0.006, 0.042, -0.004, 0.17, 0.038, 0.128, 0.13, secondary, p.highlight, '#ece2ce'),
          ...book(0.006, 0.08, 0.004, 0.154, 0.036, 0.116, -0.1, accent, s.highlight, '#f6efe0'),
          box(0.012, 0.118, 0.004, 0.068, 0.005, 0.042, '#f4ead2', {
            primitive: 'box',
            material: 'paper',
            rotY: -0.1,
            detail: true,
          }),
          box(0.064, 0.098, 0.056, 0.014, 0.006, 0.038, p.highlight, {
            primitive: 'box',
            material: 'fabric',
            rotY: -0.1,
            detail: true,
          }),
        ];
      }

      case 'photo_frame':
        return [
          box(0, 0.056, -0.044, 0.036, 0.112, 0.018, s.shadow, {
            primitive: 'chamfer',
            material: 'walnut',
            rotX: -0.34,
          }),
          box(0, 0.044, -0.018, 0.03, 0.014, 0.044, s.mid, { primitive: 'box', material: 'walnut' }),
          box(0, 0.098, 0.004, 0.15, 0.186, 0.014, p.shadow, { primitive: 'chamfer', material: 'paintedWood' }),
          ...buildRectFrameZ(0, 0.098, 0.018, 0.162, 0.198, 0.019, 0.022, primary, 'paintedWood', 'chamfer'),
          ...buildRectFrameZ(0, 0.098, 0.02, 0.126, 0.162, 0.005, 0.01, s.light, 'brushedMetal', 'box'),
          box(0, 0.098, 0.016, 0.118, 0.154, 0.008, '#f7f3eb', { primitive: 'box', material: 'paper' }),
          box(0, 0.098, 0.021, 0.092, 0.116, 0.004, mixHex(accent, '#e8f1f8', 0.45), {
            primitive: 'box',
            material: 'paper',
          }),
          box(-0.016, 0.072, 0.023, 0.052, 0.042, 0.004, s.base, { primitive: 'box', material: 'paper', detail: true }),
          box(0.02, 0.068, 0.023, 0.044, 0.032, 0.004, s.shadow, { primitive: 'box', material: 'paper', detail: true }),
          box(0.022, 0.128, 0.023, 0.022, 0.022, 0.004, a.highlight, {
            primitive: 'box',
            material: 'paper',
            detail: true,
          }),
        ];

      case 'globe':
        return [
          box(0, 0.01, 0, 0.132, 0.02, 0.132, s.shadow, { primitive: 'chamfer', material: 'walnut' }),
          box(0, 0.027, 0, 0.098, 0.016, 0.098, s.base, { primitive: 'chamfer', material: 'oak' }),
          box(0, 0.054, 0, 0.028, 0.042, 0.028, '#c59e58', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.038, 0.074, 0, 0.09, 0.014, 0.018, '#c59e58', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.082, 0.152, 0, 0.016, 0.156, 0.018, '#d4af67', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0.038, 0.23, 0, 0.09, 0.014, 0.018, '#c59e58', { primitive: 'chamfer', material: 'brushedMetal' }),
          box(0, 0.084, 0, 0.014, 0.02, 0.014, '#a68242', { primitive: 'box', material: 'brushedMetal' }),
          box(0, 0.22, 0, 0.014, 0.02, 0.014, '#a68242', { primitive: 'box', material: 'brushedMetal' }),
          box(0, 0.152, 0, 0.104, 0.104, 0.104, p.base, { primitive: 'chamfer', material: 'mattePlastic' }),
          box(0, 0.152, 0, 0.122, 0.082, 0.082, p.mid, { primitive: 'chamfer', material: 'mattePlastic' }),
          box(0, 0.152, 0, 0.082, 0.122, 0.082, p.light, { primitive: 'chamfer', material: 'mattePlastic' }),
          box(0, 0.152, 0, 0.082, 0.082, 0.122, p.base, { primitive: 'chamfer', material: 'mattePlastic' }),
          box(0, 0.214, 0, 0.048, 0.01, 0.048, '#f0f5fa', { primitive: 'box', material: 'mattePlastic' }),
          box(0, 0.09, 0, 0.048, 0.01, 0.048, '#e3ebf2', { primitive: 'box', material: 'mattePlastic' }),
          box(-0.024, 0.168, 0.058, 0.044, 0.038, 0.014, a.base, { primitive: 'box', material: 'foliage' }),
          box(0.028, 0.132, 0.058, 0.038, 0.036, 0.014, a.light, { primitive: 'box', material: 'foliage' }),
          box(0.008, 0.164, -0.058, 0.052, 0.04, 0.014, a.mid, { primitive: 'box', material: 'foliage' }),
          box(-0.058, 0.152, -0.012, 0.014, 0.044, 0.042, a.base, { primitive: 'box', material: 'foliage' }),
          box(0.058, 0.166, 0.014, 0.014, 0.034, 0.036, a.light, { primitive: 'box', material: 'foliage' }),
        ];

      case 'gift_box':
        return [
          box(0, 0.008, 0, 0.146, 0.016, 0.146, p.shadow, { primitive: 'chamfer', material: 'paper' }),
          box(0, 0.072, 0, 0.152, 0.116, 0.152, p.base, { primitive: 'bevel', material: 'paper' }),
          box(0, 0.144, 0, 0.17, 0.036, 0.17, s.base, { primitive: 'bevel', material: 'paper' }),
          box(0, 0.163, 0, 0.162, 0.008, 0.162, s.light, { primitive: 'chamfer', material: 'paper' }),
          box(0, 0.085, 0, 0.174, 0.164, 0.032, a.base, { primitive: 'chamfer', material: 'fabric' }),
          box(0, 0.085, 0, 0.032, 0.164, 0.174, a.mid, { primitive: 'chamfer', material: 'fabric' }),
          box(0, 0.178, 0, 0.034, 0.028, 0.034, a.highlight, { primitive: 'chamfer', material: 'fabric' }),
          box(-0.04, 0.184, 0, 0.056, 0.036, 0.036, a.light, { primitive: 'bevel', material: 'fabric', rotZ: 0.24 }),
          box(0.04, 0.184, 0, 0.056, 0.036, 0.036, a.light, { primitive: 'bevel', material: 'fabric', rotZ: -0.24 }),
          box(-0.028, 0.169, 0.038, 0.022, 0.012, 0.044, a.shadow, {
            primitive: 'box',
            material: 'fabric',
            rotY: 0.35,
          }),
          box(0.028, 0.169, 0.038, 0.022, 0.012, 0.044, a.shadow, {
            primitive: 'box',
            material: 'fabric',
            rotY: -0.35,
          }),
          box(0.044, 0.168, -0.042, 0.036, 0.006, 0.026, '#f6efe0', {
            primitive: 'box',
            material: 'paper',
            rotY: 0.4,
            detail: true,
          }),
        ];

      default:
        return null;
    }
  },
};
