import type { VoxelBoxSpecData } from '../../kernel/types/voxel';
import { getVoxelAssetBoxes, type VoxelRecipeDescriptor } from './voxelAssetFactory';
import { mixHex, shadeHex } from './voxelStyle';

function tint(base: string, target: string, amount: number) {
  if (!/^#[0-9a-f]{6}$/i.test(base)) return target;
  return mixHex(base, target, amount);
}

export function enhancedVoxelParts(
  item: VoxelRecipeDescriptor,
  enhancement?: number,
): {
  body: readonly VoxelBoxSpecData[];
  effects: VoxelBoxSpecData[];
} {
  const level = Number.isInteger(enhancement) ? Math.min(10, Math.max(0, enhancement!)) : 0;
  if (!level) return { body: getVoxelAssetBoxes(item), effects: [] };
  const highlight = level === 10 ? '#ffd374' : level >= 7 ? '#d799ff' : level >= 4 ? '#8be0ff' : '#a3eed5';
  const highlightDark = shadeHex(highlight, -0.14);
  const body = getVoxelAssetBoxes({
    ...item,
    palette: {
      primary: tint(item.palette.primary, highlight, level === 10 ? 0.52 : 0.08 + level * 0.035),
      secondary: tint(item.palette.secondary, highlight, level >= 7 ? 0.26 : 0.1),
      accent: tint(item.palette.accent, highlight, level >= 4 ? 0.75 : 0.18 + level * 0.12),
    },
  });
  const effects: VoxelBoxSpecData[] = [];
  if (level >= 4) {
    const s = item.scale;
    const minX = Math.min(...body.map((box) => box.pos[0] - box.scale[0] / 2));
    const maxX = Math.max(...body.map((box) => box.pos[0] + box.scale[0] / 2));
    const minZ = Math.min(...body.map((box) => box.pos[2] - box.scale[2] / 2));
    const maxZ = Math.max(...body.map((box) => box.pos[2] + box.scale[2] / 2));
    const halfX = Math.max(0.085 * s, (maxX - minX) / 2 + 0.012 * s);
    const halfZ = Math.max(0.085 * s, (maxZ - minZ) / 2 + 0.012 * s);
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const railH = 0.011 * s;
    const railT = 0.012 * s;
    // Crisp 4-rail chamfered plinth trim hugging the item footprint
    effects.push(
      {
        pos: [cx, railH / 2, cz + halfZ],
        scale: [halfX * 2 + railT, railH, railT],
        color: highlight,
        primitive: 'chamfer',
        material: 'glossyPlastic',
      },
      {
        pos: [cx, railH / 2, cz - halfZ],
        scale: [halfX * 2 + railT, railH, railT],
        color: highlight,
        primitive: 'chamfer',
        material: 'glossyPlastic',
      },
      {
        pos: [cx - halfX, railH / 2, cz],
        scale: [railT, railH, Math.max(0.02 * s, halfZ * 2 - railT)],
        color: highlightDark,
        primitive: 'chamfer',
        material: 'glossyPlastic',
      },
      {
        pos: [cx + halfX, railH / 2, cz],
        scale: [railT, railH, Math.max(0.02 * s, halfZ * 2 - railT)],
        color: highlightDark,
        primitive: 'chamfer',
        material: 'glossyPlastic',
      },
    );
    if (level >= 7) {
      const y = Math.max(...body.map((box) => box.pos[1] + box.scale[1] / 2)) + 0.032 * s;
      const spread = Math.max(0.09 * s, halfX * 0.88);
      effects.push(
        {
          pos: [cx - spread, y, cz],
          scale: [0.024 * s, 0.024 * s, 0.024 * s],
          rotY: Math.PI / 4,
          rotZ: Math.PI / 4,
          color: highlight,
          primitive: 'chamfer',
          material: 'glossyPlastic',
        },
        {
          pos: [cx + spread, y + 0.018 * s, cz],
          scale: [0.019 * s, 0.019 * s, 0.019 * s],
          rotY: Math.PI / 4,
          rotZ: Math.PI / 4,
          color: highlight,
          primitive: 'chamfer',
          material: 'glossyPlastic',
        },
      );
      if (level === 10) {
        effects.push(
          {
            pos: [cx, y + 0.044 * s, cz],
            scale: [0.034 * s, 0.034 * s, 0.034 * s],
            rotY: Math.PI / 4,
            rotZ: Math.PI / 4,
            color: highlight,
            primitive: 'chamfer',
            material: 'glossyPlastic',
          },
          {
            pos: [cx, y + 0.044 * s, cz],
            scale: [0.046 * s, 0.012 * s, 0.012 * s],
            rotY: Math.PI / 4,
            color: '#fff2be',
            primitive: 'chamfer',
            material: 'glossyPlastic',
          },
        );
      }
    }
  }
  return { body, effects };
}

const previews: Partial<
  Record<VoxelRecipeDescriptor['baseModel'], (palette: VoxelRecipeDescriptor['palette']) => VoxelBoxSpecData[]>
> = {
  mini_fan: ({ accent, secondary }) => [
    {
      pos: [0, 0.19, 0.025],
      scale: [0.028, 0.028, 0.018],
      color: secondary,
      primitive: 'chamfer',
      material: 'brushedMetal',
    },
    {
      pos: [0, 0.228, 0.024],
      scale: [0.026, 0.062, 0.011],
      color: accent,
      primitive: 'bevel',
      material: 'mattePlastic',
    },
    {
      pos: [-0.032, 0.172, 0.024],
      scale: [0.026, 0.06, 0.011],
      color: accent,
      rotZ: 2.09,
      primitive: 'bevel',
      material: 'mattePlastic',
    },
    {
      pos: [0.032, 0.172, 0.024],
      scale: [0.026, 0.06, 0.011],
      color: accent,
      rotZ: 4.19,
      primitive: 'bevel',
      material: 'mattePlastic',
    },
  ],
  aquarium: ({ accent }) => [
    {
      pos: [0.024, 0.132, 0.01],
      scale: [0.048, 0.028, 0.022],
      color: '#ffae5c',
      primitive: 'bevel',
      material: 'glossyPlastic',
    },
    {
      pos: [-0.008, 0.132, 0.01],
      scale: [0.022, 0.026, 0.012],
      color: '#e87c3e',
      primitive: 'chamfer',
      material: 'glossyPlastic',
    },
    {
      pos: [0.022, 0.15, 0.01],
      scale: [0.02, 0.01, 0.01],
      color: '#ffcb88',
      primitive: 'chamfer',
      material: 'glossyPlastic',
    },
    {
      pos: [0.04, 0.136, 0.021],
      scale: [0.008, 0.008, 0.004],
      color: '#1b222c',
      primitive: 'box',
      material: 'glossyPlastic',
    },
    {
      pos: [-0.044, 0.146, 0.018],
      scale: [0.011, 0.011, 0.011],
      color: accent,
      primitive: 'chamfer',
      material: 'glass',
    },
    {
      pos: [-0.034, 0.166, 0.012],
      scale: [0.008, 0.008, 0.008],
      color: '#e6f8ff',
      primitive: 'chamfer',
      material: 'glass',
    },
  ],
  living_plant: ({ accent, secondary }) => [
    {
      pos: [0, 0.152, 0],
      scale: [0.02, 0.068, 0.02],
      color: shadeHex(accent, -0.18),
      primitive: 'bevel',
      material: 'foliage',
    },
    {
      pos: [-0.034, 0.168, 0.008],
      scale: [0.056, 0.016, 0.038],
      rotZ: 0.34,
      color: accent,
      primitive: 'bevel',
      material: 'foliage',
    },
    {
      pos: [0.034, 0.178, -0.008],
      scale: [0.056, 0.016, 0.038],
      rotZ: -0.34,
      color: shadeHex(accent, 0.14),
      primitive: 'bevel',
      material: 'foliage',
    },
    {
      pos: [0.004, 0.198, 0.01],
      scale: [0.034, 0.018, 0.034],
      rotY: 0.45,
      color: secondary,
      primitive: 'chamfer',
      material: 'ceramic',
    },
  ],
};

export function getItemPreviewParts(item: VoxelRecipeDescriptor, enhancement?: number) {
  const parts = enhancedVoxelParts(item, enhancement);
  const details = previews[item.baseModel]?.(item.palette);
  if (!details) return parts;
  return {
    ...parts,
    body: [
      ...parts.body,
      ...details.map((box): VoxelBoxSpecData => ({
        ...box,
        pos: [box.pos[0] * item.scale, box.pos[1] * item.scale, box.pos[2] * item.scale],
        scale: [box.scale[0] * item.scale, box.scale[1] * item.scale, box.scale[2] * item.scale],
      })),
    ],
  };
}
