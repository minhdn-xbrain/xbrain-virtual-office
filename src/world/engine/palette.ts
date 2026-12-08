import { CORPORATE_COZY_PALETTE } from '../../kernel/types/voxelPalette';
import { hashStringDeterministic } from '../../kernel/types/deterministicHash';
import { deriveToneRamp, mixHex, shadeHex, type ToneRamp } from './voxelStyle';

export { CORPORATE_COZY_PALETTE, deriveToneRamp, hashStringDeterministic, mixHex, shadeHex, type ToneRamp };

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * Validates that a string is a 6-digit hexadecimal color (e.g. #DF7138).
 */
export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value);
}

/**
 * Deterministically picks one shade from a harmonized palette family using an object ID.
 */
export function pickDeterministicShade(objectId: string, shades: readonly string[]): string {
  if (shades.length === 0) return '#EDEAE4';
  const idx = hashStringDeterministic(objectId) % shades.length;
  return shades[idx];
}

/**
 * Flattens all color strings in CORPORATE_COZY_PALETTE for integrity validation.
 */
export function collectAllPaletteColors(): string[] {
  const colors: string[] = [];
  const walk = (node: unknown): void => {
    if (typeof node === 'string') {
      colors.push(node);
    } else if (Array.isArray(node)) {
      for (const item of node) walk(item);
    } else if (node && typeof node === 'object') {
      for (const value of Object.values(node)) walk(value);
    }
  };
  walk(CORPORATE_COZY_PALETTE);
  return colors;
}
