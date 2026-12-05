import type { VoxelBoxSpecData } from '../../kernel/types/voxel';
import { getVoxelAssetBoxes, type VoxelRecipeDescriptor } from './voxelAssetFactory';

function tint(base: string, target: string, amount: number) {
  if (!/^#[0-9a-f]{6}$/i.test(base)) return target;
  const a = parseInt(base.slice(1), 16);
  const b = parseInt(target.slice(1), 16);
  return '#' + [16, 8, 0].map((shift) => {
    const x = (a >> shift) & 255;
    const y = (b >> shift) & 255;
    return Math.round(x + (y - x) * amount).toString(16).padStart(2, '0');
  }).join('');
}

export function enhancedVoxelParts(item: VoxelRecipeDescriptor, enhancement?: number): {
  body: readonly VoxelBoxSpecData[]; effects: VoxelBoxSpecData[];
} {
  const level = Number.isInteger(enhancement) ? Math.min(10, Math.max(0, enhancement!)) : 0;
  if (!level) return { body: getVoxelAssetBoxes(item), effects: [] };
  const highlight = level === 10 ? '#ffd374' : level >= 7 ? '#d799ff' : level >= 4 ? '#8be0ff' : '#a3eed5';
  const body = getVoxelAssetBoxes({ ...item, palette: {
    primary: tint(item.palette.primary, highlight, level === 10 ? .52 : .08 + level * .035),
    secondary: tint(item.palette.secondary, highlight, level >= 7 ? .26 : .10),
    accent: tint(item.palette.accent, highlight, level >= 4 ? .75 : .18 + level * .12),
  } });
  const effects: VoxelBoxSpecData[] = [];
  if (level >= 4) {
    const s = item.scale;
    const width = .105 * s;
    const height = .012 * s;
    effects.push({ pos: [0, height, width], scale: [width * 2.4, height, height], color: highlight });
    effects.push({ pos: [0, height, -width], scale: [width * 2.4, height, height], color: highlight });
    if (level >= 7) {
      const y = Math.max(...body.map((box) => box.pos[1] + box.scale[1] / 2)) + .03 * s;
      effects.push({ pos: [-width, y, 0], scale: [.026 * s, .026 * s, .026 * s], rotY: Math.PI / 4, color: highlight });
      effects.push({ pos: [width, y + .02 * s, 0], scale: [.02 * s, .02 * s, .02 * s], rotY: Math.PI / 4, color: highlight });
      if (level === 10) effects.push({ pos: [0, y + .04 * s, 0], scale: [.038 * s, .038 * s, .038 * s], rotY: Math.PI / 4, color: highlight });
    }
  }
  return { body, effects };
}

const previews: Partial<Record<VoxelRecipeDescriptor['baseModel'], (palette: VoxelRecipeDescriptor['palette']) => VoxelBoxSpecData[]>> = {
  mini_fan: ({ accent }) => [
    { pos: [0, .228, .024], scale: [.026, .065, .012], color: accent },
    { pos: [-.032, .174, .024], scale: [.026, .062, .012], color: accent, rotZ: 2.09 },
    { pos: [.032, .174, .024], scale: [.026, .062, .012], color: accent, rotZ: 4.19 },
  ],
  aquarium: ({ accent }) => [
    { pos: [.033, .135, .028], scale: [.056, .032, .027], color: '#ffc275' },
    { pos: [0, .135, .028], scale: [.027, .027, .014], color: '#e6854a' },
    { pos: [-.045, .145, .038], scale: [.012, .012, .012], color: accent },
  ],
};

export function getItemPreviewParts(item: VoxelRecipeDescriptor, enhancement?: number) {
  const parts = enhancedVoxelParts(item, enhancement);
  const details = previews[item.baseModel]?.(item.palette);
  if (!details) return parts;
  return { ...parts, body: [...parts.body, ...details.map((box): VoxelBoxSpecData => ({
    ...box,
    pos: [box.pos[0] * item.scale, box.pos[1] * item.scale, box.pos[2] * item.scale],
    scale: [box.scale[0] * item.scale, box.scale[1] * item.scale, box.scale[2] * item.scale],
  }))] };
}
