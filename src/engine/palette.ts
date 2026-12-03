/**
 * V2.6 Corporate Cozy Multi-Shade Palette (Pure Zero-Dependency Engine Module).
 * Every material family provides 3–5 harmonized shades:
 * - Lighter top-facing highlights
 * - Warm balanced base tones
 * - Darker recessed/underside shades
 * - Selective brand & botanical accents
 */

export const CORPORATE_COZY_PALETTE = {
  brandOrange: {
    highlight: '#EC8A55',
    base: '#DF7138',
    mid: '#C85F2A',
    deep: '#A64B1F',
  },
  warmOak: {
    light: '#E5CFA9',
    base: '#D8BB8E',
    grain: '#C7A676',
    darkTrim: '#A88659',
  },
  officeCarpet: {
    light: '#6E7276',
    base: '#626568',
    darkWoven: '#55585C',
    border: '#484B4F',
  },
  industrialCeiling: {
    charcoal: '#33363A',
    base: '#252525',
    deep: '#1A1C1E',
  },
  ceilingPipes: {
    mainRed: '#C83E37',
    darkRed: '#A8302A',
    hangerDark: '#1F2226',
  },
  wallsAndMetals: {
    offWhite: '#EDEAE4',
    secondaryWall: '#E2DDD5',
    slateMetal: '#3B4048',
    secondaryMetal: '#4D545E',
    brushedSilver: '#B8C0C8',
  },
  botanical: {
    deepLeaf: '#356840',
    baseLeaf: '#47824E',
    midLeaf: '#5C9B5C',
    highlightLeaf: '#7AB46E',
    terracottaPot: '#C27451',
    ceramicPot: '#E9E4DC',
    slatePot: '#49505A',
    soil: '#574030',
  },
  screens: {
    offBg: '#232830',
    codeBg: '#1F2937',
    codeAccentA: '#60A5FA',
    codeAccentB: '#34D399',
    chartAccentA: '#F59E0B',
    chartAccentB: '#EC8A55',
    dashAccent: '#93C5FD',
    ledGreen: '#34D399',
    ledAmber: '#FBBF24',
  },
  books: [
    '#C85F2A',
    '#3B5B82',
    '#4A7A68',
    '#B88B4A',
    '#6B5B7B',
    '#52616B',
    '#A64B1F',
    '#7D8F69',
  ],
  stickyNotes: [
    '#FDE68A',
    '#FDBA74',
    '#BFDBFE',
    '#BBF7D0',
    '#FECDD3',
    '#DDD6FE',
  ],
} as const;

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * Validates that a string is a 6-digit hexadecimal color (e.g. #DF7138).
 */
export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value);
}

/**
 * Deterministic 32-bit FNV-1a hash for stable object-ID-based material/variant selection.
 * Never uses Math.random().
 */
export function hashStringDeterministic(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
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
