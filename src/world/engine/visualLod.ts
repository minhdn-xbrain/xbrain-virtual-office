import type { CameraMode } from '../types/worldTypes';
import type { GraphicsQuality } from '../../kernel/types/world';
import { getGraphicsPreset } from './graphicsSettings';
import { hashStringDeterministic } from './palette';

export type VisualLodTier = 'near' | 'mid' | 'far';

export type VisualObjectCategory =
  | 'player_avatar'
  | 'remote_avatar'
  | 'npc'
  | 'pet'
  | 'desk'
  | 'seat'
  | 'my_desk_item'
  | 'interactive_furniture'
  | 'zone_architecture'
  | 'decorative_prop'
  | 'micro_detail';

/**
 * Thresholds calibrated directly to the existing camera implementation:
 * - Isometric OrthographicCamera zoom range: [20, 76], default = 38
 *   - near: zoom >= 46 (exits near below 42)
 *   - mid:  zoom >= 29 (exits mid below 26)
 *   - far:  zoom < 29
 * - Perspective (Third-Person distance [3.0..9.0m], First-Person eye camera):
 *   - near: distance <= 7.0m (exits near above 7.8m)
 *   - mid:  distance <= 15.0m (exits mid above 16.2m)
 *   - far:  distance > 15.0m
 */
export const ORTHO_LOD_THRESHOLDS = {
  nearEnter: 46,
  nearExit: 42,
  midEnter: 29,
  midExit: 26,
} as const;

export const PERSPECTIVE_LOD_THRESHOLDS = {
  nearEnter: 7.0,
  nearExit: 7.8,
  midEnter: 15.0,
  midExit: 16.2,
} as const;

const CRITICAL_CATEGORIES: ReadonlySet<VisualObjectCategory> = new Set([
  'player_avatar',
  'remote_avatar',
  'npc',
  'pet',
  'desk',
  'seat',
  'my_desk_item',
  'interactive_furniture',
  'zone_architecture',
]);

/**
 * Resolves Isometric OrthographicCamera LOD tier with hysteresis to prevent
 * rapid flicker when zooming near threshold boundaries.
 */
export function resolveOrthoLodTier(
  orthoZoom: number,
  previousTier: VisualLodTier = 'mid',
): VisualLodTier {
  const z = Number.isFinite(orthoZoom) ? orthoZoom : 38;

  if (previousTier === 'near') {
    if (z >= ORTHO_LOD_THRESHOLDS.nearExit) return 'near';
    return z >= ORTHO_LOD_THRESHOLDS.midEnter ? 'mid' : 'far';
  }

  if (previousTier === 'mid') {
    if (z >= ORTHO_LOD_THRESHOLDS.nearEnter) return 'near';
    if (z < ORTHO_LOD_THRESHOLDS.midExit) return 'far';
    return 'mid';
  }

  // previousTier === 'far'
  if (z >= ORTHO_LOD_THRESHOLDS.nearEnter) return 'near';
  if (z >= ORTHO_LOD_THRESHOLDS.midEnter) return 'mid';
  return 'far';
}

/**
 * Resolves PerspectiveCamera (Third-Person / First-Person) LOD tier from distance
 * in meters with hysteresis to prevent rapid threshold flicker.
 */
export function resolvePerspectiveLodTier(
  distanceMeters: number,
  previousTier: VisualLodTier = 'mid',
): VisualLodTier {
  const d = Number.isFinite(distanceMeters) ? Math.max(0, distanceMeters) : 5.4;

  if (previousTier === 'near') {
    if (d <= PERSPECTIVE_LOD_THRESHOLDS.nearExit) return 'near';
    return d <= PERSPECTIVE_LOD_THRESHOLDS.midEnter ? 'mid' : 'far';
  }

  if (previousTier === 'mid') {
    if (d <= PERSPECTIVE_LOD_THRESHOLDS.nearEnter) return 'near';
    if (d > PERSPECTIVE_LOD_THRESHOLDS.midExit) return 'far';
    return 'mid';
  }

  // previousTier === 'far'
  if (d <= PERSPECTIVE_LOD_THRESHOLDS.nearEnter) return 'near';
  if (d <= PERSPECTIVE_LOD_THRESHOLDS.midEnter) return 'mid';
  return 'far';
}

/**
 * Unified camera-aware LOD resolver supporting all 3 camera modes.
 */
export function resolveCameraLodTier(
  cameraMode: CameraMode,
  orthoZoom: number,
  perspectiveDistance: number,
  previousTier: VisualLodTier = 'mid',
): VisualLodTier {
  if (cameraMode === 'isometric') {
    return resolveOrthoLodTier(orthoZoom, previousTier);
  }
  if (cameraMode === 'firstPerson') {
    return resolvePerspectiveLodTier(Math.min(perspectiveDistance, 4.0), previousTier);
  }
  return resolvePerspectiveLodTier(perspectiveDistance, previousTier);
}

/**
 * Gameplay-critical objects MUST NEVER be hidden by GraphicsQuality or LOD.
 */
export function isGameplayCriticalCategory(category: VisualObjectCategory): boolean {
  return CRITICAL_CATEGORIES.has(category);
}

/**
 * Whether Level D micro details (power LEDs, tiny accents, keycap highlights, sticky micro tabs)
 * should be visible for the given GraphicsQuality and current LOD tier.
 */
export function areMicroDetailsVisible(
  quality: GraphicsQuality,
  lodTier: VisualLodTier,
): boolean {
  const preset = getGraphicsPreset(quality);
  if (!preset.microDetailsVisible) return false;
  if (quality === 'high') return true;
  // Medium: micro details visible at near & mid LOD, culled cleanly at far overview
  return lodTier === 'near' || lodTier === 'mid';
}

/**
 * Deterministic object-ID-based decorative visibility check.
 * Gameplay-critical categories ALWAYS return true regardless of quality or LOD.
 */
export function shouldRenderVisualObject(
  objectId: string,
  category: VisualObjectCategory,
  quality: GraphicsQuality,
  lodTier: VisualLodTier,
): boolean {
  if (isGameplayCriticalCategory(category)) {
    return true;
  }

  if (category === 'micro_detail') {
    if (!areMicroDetailsVisible(quality, lodTier)) return false;
  }

  const preset = getGraphicsPreset(quality);
  if (preset.decorativeDetailRatio >= 1.0) {
    return true;
  }

  const normalizedHash = (hashStringDeterministic(objectId) % 1000) / 1000;
  return normalizedHash < preset.decorativeDetailRatio;
}

/**
 * Ambient animation intensity factor scaled by GraphicsQuality (0 disables foliage sway on low).
 */
export function getAmbientAnimationScale(
  quality: GraphicsQuality,
  kind: 'steam' | 'led' | 'screen' | 'clock' | 'pet' | 'plant_sway' | 'collectible',
): number {
  const preset = getGraphicsPreset(quality);
  if (kind === 'plant_sway' && quality === 'low') {
    return 0;
  }
  if (kind === 'clock') {
    return 1; // Real-time wall clock always ticks accurately at 1Hz
  }
  return preset.ambientAnimationLevel;
}
