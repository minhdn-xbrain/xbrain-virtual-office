import type { VoxelBoxSpecData } from '../../kernel/types/voxel';

export const ENHANCEMENT_PREVIEW_TIERS = [0, 4, 7, 10] as const;

export type GridNavigationDirection = 'prev' | 'next' | 'up' | 'down';

export interface ModelFraming {
  centerX: number;
  centerY: number;
  centerZ: number;
  minY: number;
  width: number;
  height: number;
  depth: number;
  maxExtent: number;
  fitScale: number;
  pedestalRadius: number;
  targetY: number;
}

const TARGET_MODEL_SPAN = 1.48;
const MIN_FIT_SCALE = 0.45;
const MAX_FIT_SCALE = 8.5;

/**
 * Computes consistent auto-framing metrics from procedural voxel boxes so small desk props,
 * medium pets, and large seasonal decorations all rest flush on y = 0 and fill the turntable cleanly.
 */
export function computeModelFraming(boxes: readonly VoxelBoxSpecData[]): ModelFraming {
  if (boxes.length === 0) {
    return {
      centerX: 0,
      centerY: 0.25,
      centerZ: 0,
      minY: 0,
      width: 0.5,
      height: 0.5,
      depth: 0.5,
      maxExtent: 0.5,
      fitScale: TARGET_MODEL_SPAN / 0.5,
      pedestalRadius: 0.85,
      targetY: 0.72,
    };
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;

  for (const box of boxes) {
    const hx = Math.abs(box.scale[0]) / 2;
    const hy = Math.abs(box.scale[1]) / 2;
    const hz = Math.abs(box.scale[2]) / 2;
    const hasRotation = Boolean(box.rotX || box.rotY || box.rotZ);
    const padX = hasRotation ? Math.hypot(hx, hz) : hx;
    const padY = hasRotation ? Math.hypot(hy, Math.max(hx, hz)) : hy;
    const padZ = hasRotation ? Math.hypot(hx, hz) : hz;

    minX = Math.min(minX, box.pos[0] - padX);
    maxX = Math.max(maxX, box.pos[0] + padX);
    minY = Math.min(minY, box.pos[1] - (hasRotation ? Math.min(padY, hy * 1.15) : hy));
    maxY = Math.max(maxY, box.pos[1] + padY);
    minZ = Math.min(minZ, box.pos[2] - padZ);
    maxZ = Math.max(maxZ, box.pos[2] + padZ);
  }

  const width = Math.max(0.02, maxX - minX);
  const height = Math.max(0.02, maxY - minY);
  const depth = Math.max(0.02, maxZ - minZ);
  const horizontalDiagonal = Math.hypot(width, depth);
  const maxExtent = Math.max(height * 1.08, horizontalDiagonal * 0.86, 0.08);
  const fitScale = Math.min(MAX_FIT_SCALE, Math.max(MIN_FIT_SCALE, TARGET_MODEL_SPAN / maxExtent));
  const scaledHeight = height * fitScale;
  const scaledFootprintRadius = (horizontalDiagonal * fitScale) / 2;

  return {
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
    centerZ: (minZ + maxZ) / 2,
    minY,
    width,
    height,
    depth,
    maxExtent,
    fitScale,
    pedestalRadius: Math.min(1.08, Math.max(0.68, scaledFootprintRadius * 1.28)),
    targetY: Math.max(0.32, scaledHeight * 0.46),
  };
}

/**
 * Ensures an item is always selected whenever the visible list is non-empty.
 * Keeps the user's preferred selection if still visible; otherwise auto-selects the first visible item.
 */
export function resolveSelectedKey(
  items: readonly { key: string }[],
  preferredKey: string | null | undefined,
): string | null {
  if (items.length === 0) return null;
  if (preferredKey && items.some((entry) => entry.key === preferredKey)) {
    return preferredKey;
  }
  return items[0].key;
}

/**
 * Moves selection cleanly across a 1D list or 2D responsive grid with wrapping for prev/next
 * and clamped row jumps for up/down.
 */
export function stepGridSelection(
  keys: readonly string[],
  currentKey: string | null | undefined,
  direction: GridNavigationDirection,
  columns: number,
): string | null {
  const count = keys.length;
  if (count === 0) return null;

  const safeCols = Math.max(1, Math.floor(columns));
  const currentIndex = currentKey ? keys.indexOf(currentKey) : -1;
  if (currentIndex < 0) {
    return direction === 'prev' ? keys[count - 1] : keys[0];
  }

  switch (direction) {
    case 'prev':
      return keys[(currentIndex - 1 + count) % count];
    case 'next':
      return keys[(currentIndex + 1) % count];
    case 'up': {
      const target = currentIndex - safeCols;
      return keys[target >= 0 ? target : currentIndex];
    }
    case 'down': {
      const target = currentIndex + safeCols;
      return keys[target < count ? target : count - 1];
    }
  }
}

/**
 * Returns true if keyboard arrow events should stay inside an editable field rather than cycling items.
 */
export function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const element = target as { tagName?: string; isContentEditable?: boolean; type?: string };
  if (element.isContentEditable) return true;
  const tag = element.tagName?.toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (element.type ?? 'text').toLowerCase();
    return !['button', 'checkbox', 'radio', 'submit', 'reset'].includes(type);
  }
  return false;
}

// Matches the two-column base layout and three-column Tailwind sm layout.
export function catalogGridColumns(viewportWidth = 0): number {
  return viewportWidth >= 640 ? 3 : 2;
}

interface CatalogKeyboardTarget {
  addEventListener(type: 'keydown', listener: (event: KeyboardEvent) => void): void;
  removeEventListener(type: 'keydown', listener: (event: KeyboardEvent) => void): void;
}

const catalogArrowDirections = new Map<string, GridNavigationDirection>([
  ['ArrowRight', 'next'],
  ['ArrowLeft', 'prev'],
  ['ArrowDown', 'down'],
  ['ArrowUp', 'up'],
]);

export function bindCatalogGridKeyboard(
  target: CatalogKeyboardTarget,
  stepSelection: (direction: GridNavigationDirection) => void,
): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (isEditableEventTarget(event.target)) return;

    const direction = catalogArrowDirections.get(event.key);
    if (!direction) return;
    event.preventDefault();
    stepSelection(direction);
  };

  target.addEventListener('keydown', onKeyDown);
  return () => target.removeEventListener('keydown', onKeyDown);
}
