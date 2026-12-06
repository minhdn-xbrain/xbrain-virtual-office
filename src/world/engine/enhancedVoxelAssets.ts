import type { VoxelBoxSpecData } from '../../kernel/types/voxel';
import { getVoxelAssetBoxes, type VoxelRecipeDescriptor } from './voxelAssetFactory';

function tint(base: string, target: string, amount: number) {
  if (!/^#[0-9a-f]{6}$/i.test(base)) return target;
  const a = parseInt(base.slice(1), 16);
  const b = parseInt(target.slice(1), 16);
  return (
    '#' +
    [16, 8, 0]
      .map((shift) => {
        const x = (a >> shift) & 255;
        const y = (b >> shift) & 255;
        return Math.round(x + (y - x) * amount)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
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
    const width = 0.105 * s;
    const height = 0.012 * s;
    effects.push({ pos: [0, height, width], scale: [width * 2.4, height, height], color: highlight });
    effects.push({ pos: [0, height, -width], scale: [width * 2.4, height, height], color: highlight });
    if (level >= 7) {
      const y = Math.max(...body.map((box) => box.pos[1] + box.scale[1] / 2)) + 0.03 * s;
      effects.push({
        pos: [-width, y, 0],
        scale: [0.026 * s, 0.026 * s, 0.026 * s],
        rotY: Math.PI / 4,
        color: highlight,
      });
      effects.push({
        pos: [width, y + 0.02 * s, 0],
        scale: [0.02 * s, 0.02 * s, 0.02 * s],
        rotY: Math.PI / 4,
        color: highlight,
      });
      if (level === 10)
        effects.push({
          pos: [0, y + 0.04 * s, 0],
          scale: [0.038 * s, 0.038 * s, 0.038 * s],
          rotY: Math.PI / 4,
          color: highlight,
        });
    }
  }
  return { body, effects };
}

const previews: Partial<
  Record<VoxelRecipeDescriptor['baseModel'], (palette: VoxelRecipeDescriptor['palette']) => VoxelBoxSpecData[]>
> = {
  mini_fan: ({ accent }) => [
    { pos: [0, 0.228, 0.024], scale: [0.026, 0.065, 0.012], color: accent },
    { pos: [-0.032, 0.174, 0.024], scale: [0.026, 0.062, 0.012], color: accent, rotZ: 2.09 },
    { pos: [0.032, 0.174, 0.024], scale: [0.026, 0.062, 0.012], color: accent, rotZ: 4.19 },
  ],
  aquarium: ({ accent }) => [
    { pos: [0.033, 0.135, 0.028], scale: [0.056, 0.032, 0.027], color: '#ffc275' },
    { pos: [0, 0.135, 0.028], scale: [0.027, 0.027, 0.014], color: '#e6854a' },
    { pos: [-0.045, 0.145, 0.038], scale: [0.012, 0.012, 0.012], color: accent },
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
