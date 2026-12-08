import type { VoxelBoxSpecData, VoxelMaterial, VoxelPrimitive } from '../../kernel/types/voxel';

const HEX_6_RE = /^#([0-9a-f]{6})$/i;

export interface ToneRamp {
  highlight: string;
  light: string;
  base: string;
  mid: string;
  shadow: string;
  deep: string;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function parseHex(hex: string): [number, number, number] | null {
  const m = HEX_6_RE.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(r: number, g: number, b: number): string {
  return (
    '#' + [clampByte(r), clampByte(g), clampByte(b)].map((channel) => channel.toString(16).padStart(2, '0')).join('')
  );
}

/**
 * Linearly blends two 6-digit hex colors. Falls back safely if either input is malformed.
 */
export function mixHex(from: string, to: string, amount: number): string {
  const t = Math.max(0, Math.min(1, Number.isFinite(amount) ? amount : 0));
  const a = parseHex(from);
  const b = parseHex(to);
  if (!a) return b ? toHex(b[0], b[1], b[2]) : '#d8bb8e';
  if (!b) return toHex(a[0], a[1], a[2]);
  return toHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

/**
 * Shifts a hex color lighter (>0, subtly warmed toward cozy sunlight) or darker (<0, subtly cooled).
 * Keeps adjacent voxel blocks distinct without breaking the Corporate Cozy palette.
 */
export function shadeHex(hex: string, amount: number): string {
  if (!Number.isFinite(amount) || amount === 0) {
    const parsed = parseHex(hex);
    return parsed ? toHex(parsed[0], parsed[1], parsed[2]) : '#d8bb8e';
  }
  return amount > 0 ? mixHex(hex, '#fff6e8', Math.min(0.85, amount)) : mixHex(hex, '#202630', Math.min(0.85, -amount));
}

/**
 * Generates a cohesive 6-step Corporate Cozy tone ramp from any valid 6-digit hex base color.
 */
export function deriveToneRamp(baseHex: string): ToneRamp {
  const safeBase = shadeHex(baseHex, 0);
  return {
    highlight: shadeHex(safeBase, 0.24),
    light: shadeHex(safeBase, 0.12),
    base: safeBase,
    mid: shadeHex(safeBase, -0.1),
    shadow: shadeHex(safeBase, -0.22),
    deep: shadeHex(safeBase, -0.36),
  };
}

export type BoxFinish = number | Omit<VoxelBoxSpecData, 'pos' | 'scale' | 'color'>;

/**
 * Pure deterministic builder for a single VoxelBoxSpecData entry.
 */
export function voxelBox(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: string,
  finish?: BoxFinish,
): VoxelBoxSpecData {
  return {
    pos: [x, y, z],
    scale: [sx, sy, sz],
    color,
    ...(typeof finish === 'number' ? { rotY: finish } : finish),
  };
}

export interface SteppedPotOptions {
  width: number;
  height: number;
  color: string;
  soilColor?: string;
  material?: VoxelMaterial;
  primitive?: VoxelPrimitive;
  pebbles?: boolean;
}

/**
 * Builds a handcrafted Refined Blocky stepped planter pot (bottom-center pivoted at y = 0)
 * with recessed foot base, main body, subtle mid band, overhanging rim lip, and recessed dark soil.
 */
export function buildSteppedPot({
  width,
  height,
  color,
  soilColor = '#563f2f',
  material = 'ceramic',
  primitive = 'bevel',
  pebbles = true,
}: SteppedPotOptions): VoxelBoxSpecData[] {
  const tone = deriveToneRamp(color);
  const footH = height * 0.18;
  const bodyH = height * 0.58;
  const rimH = height * 0.24;
  const footY = footH / 2;
  const bodyY = footH + bodyH / 2;
  const rimY = footH + bodyH + rimH / 2;
  const soilY = height - rimH * 0.22;

  const parts: VoxelBoxSpecData[] = [
    // Grounded base foot
    voxelBox(0, footY, 0, width * 0.78, footH, width * 0.78, tone.shadow, { primitive: 'chamfer', material }),
    // Main pot body
    voxelBox(0, bodyY, 0, width * 0.9, bodyH, width * 0.9, tone.base, { primitive, material }),
    // Decorative recessed horizontal stripe band
    voxelBox(0, footH + bodyH * 0.62, 0, width * 0.935, bodyH * 0.16, width * 0.935, tone.mid, {
      primitive: 'chamfer',
      material,
    }),
    // Stepped upper rim lip
    voxelBox(0, rimY, 0, width, rimH, width, tone.light, { primitive: 'chamfer', material }),
    // Earthy soil bed tucked inside rim
    voxelBox(0, soilY, 0, width * 0.8, rimH * 0.62, width * 0.8, soilColor, { primitive: 'box', material: 'soil' }),
  ];

  if (pebbles) {
    const soilTop = soilY + rimH * 0.34;
    parts.push(
      voxelBox(-width * 0.2, soilTop, width * 0.18, width * 0.16, height * 0.08, width * 0.14, '#8b8378', {
        primitive: 'box',
        material: 'stone',
        detail: true,
      }),
      voxelBox(width * 0.22, soilTop, -width * 0.14, width * 0.12, height * 0.07, width * 0.14, '#736c63', {
        primitive: 'box',
        material: 'stone',
        detail: true,
      }),
    );
  }

  return parts;
}

export interface RectangularTrayOptions {
  width: number;
  height: number;
  depth: number;
  color: string;
  soilColor?: string;
  material?: VoxelMaterial;
}

/**
 * Builds a shallow rectangular ceramic bonsai tray with 4 corner feet, stepped lip rim, and soil bed.
 */
export function buildRectangularTray({
  width,
  height,
  depth,
  color,
  soilColor = '#563e2e',
  material = 'ceramic',
}: RectangularTrayOptions): VoxelBoxSpecData[] {
  const tone = deriveToneRamp(color);
  const footH = Math.max(0.01, height * 0.22);
  const bodyH = height * 0.56;
  const rimH = height * 0.22;
  const fx = width * 0.36;
  const fz = depth * 0.34;

  return [
    // Four corner tray feet
    voxelBox(-fx, footH / 2, -fz, width * 0.16, footH, depth * 0.18, tone.shadow, { primitive: 'box', material }),
    voxelBox(fx, footH / 2, -fz, width * 0.16, footH, depth * 0.18, tone.shadow, { primitive: 'box', material }),
    voxelBox(-fx, footH / 2, fz, width * 0.16, footH, depth * 0.18, tone.shadow, { primitive: 'box', material }),
    voxelBox(fx, footH / 2, fz, width * 0.16, footH, depth * 0.18, tone.shadow, { primitive: 'box', material }),
    // Lower tray basin
    voxelBox(0, footH + bodyH / 2, 0, width * 0.92, bodyH, depth * 0.9, tone.base, { primitive: 'chamfer', material }),
    // Crisp overhanging lip rim
    voxelBox(0, footH + bodyH + rimH / 2, 0, width, rimH, depth, tone.light, { primitive: 'chamfer', material }),
    // Recessed earthy soil mound
    voxelBox(0, height - rimH * 0.18, 0, width * 0.84, rimH * 0.72, depth * 0.8, soilColor, {
      primitive: 'box',
      material: 'soil',
    }),
  ];
}

export interface FoliageClusterOptions {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  baseColor: string;
  rotY?: number;
}

/**
 * Builds a layered 5-block cubic foliage canopy pad with shadow underside, mid body,
 * offset shoulder tufts, and a bright sunlit top crown block.
 */
export function buildFoliageCluster({
  x,
  y,
  z,
  rx,
  ry,
  rz,
  baseColor,
  rotY = 0,
}: FoliageClusterOptions): VoxelBoxSpecData[] {
  const tone = deriveToneRamp(baseColor);
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const place = (
    lx: number,
    ly: number,
    lz: number,
    sx: number,
    sy: number,
    sz: number,
    color: string,
    detail = false,
  ) =>
    voxelBox(x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos, sx, sy, sz, color, {
      primitive: 'bevel',
      material: 'foliage',
      rotY,
      ...(detail ? { detail: true } : {}),
    });

  return [
    // Deep shadow underside anchor
    place(0, -ry * 0.24, 0, rx * 0.84, ry * 0.44, rz * 0.84, tone.shadow),
    // Main mid-tone cubic crown
    place(0, 0.04 * ry, 0, rx, ry * 0.56, rz, tone.base),
    // Asymmetrical side tufts for organic blocky rhythm
    place(-rx * 0.34, ry * 0.1, rz * 0.18, rx * 0.52, ry * 0.48, rz * 0.56, tone.mid),
    place(rx * 0.3, ry * 0.14, -rz * 0.16, rx * 0.48, ry * 0.44, rz * 0.52, tone.light),
    // Sunlit top voxel tuft
    place(rx * 0.06, ry * 0.38, rz * 0.05, rx * 0.52, ry * 0.36, rz * 0.48, tone.highlight),
  ];
}

/**
 * Builds a recessed 4-rail rectangular blocky frame around a face centered at (x, y, z)
 * facing +Z, giving authentic shadow depth to picture frames, screens, speakers, and panels.
 */
export function buildRectFrameZ(
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  railThickness: number,
  depth: number,
  color: string,
  material: VoxelMaterial = 'paintedWood',
  primitive: VoxelPrimitive = 'chamfer',
): VoxelBoxSpecData[] {
  const tone = deriveToneRamp(color);
  const innerH = Math.max(0.004, height - railThickness * 2);
  return [
    // Top rail (slightly lighter catching top light)
    voxelBox(x, y + height / 2 - railThickness / 2, z, width, railThickness, depth, tone.light, {
      primitive,
      material,
    }),
    // Bottom rail (slightly darker)
    voxelBox(x, y - height / 2 + railThickness / 2, z, width, railThickness, depth, tone.shadow, {
      primitive,
      material,
    }),
    // Left & right side rails
    voxelBox(x - width / 2 + railThickness / 2, y, z, railThickness, innerH, depth, tone.base, {
      primitive,
      material,
    }),
    voxelBox(x + width / 2 - railThickness / 2, y, z, railThickness, innerH, depth, tone.mid, {
      primitive,
      material,
    }),
  ];
}
