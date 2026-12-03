import type { CameraMode, LightingMode } from '../types/game';

export interface LightingModePreset {
  id: LightingMode;
  labelVi: string;
  backgroundColor: string;
  exposure: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPosition: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  ceilingLightColor: string;
  ceilingLightEmissive: string;
  ceilingLightEmissiveIntensity: number;
  ceilingFillIntensity: number;
  screenEmissiveColor: string;
  screenBaseIntensity: number;
  screenActiveIntensity: number;
  windowTint: string;
  overtimeGlowDefault: boolean;
}

export const LIGHTING_MODE_ORDER: readonly LightingMode[] = [
  'day',
  'sunset',
  'overtime',
] as const;

export const LIGHTING_PRESETS: Record<LightingMode, LightingModePreset> = {
  day: {
    id: 'day',
    labelVi: 'Ban ngày',
    backgroundColor: '#e4e9ef',
    exposure: 1.05,
    hemiSkyColor: '#e4f0ff',
    hemiGroundColor: '#9c968d',
    hemiIntensity: 0.88,
    keyColor: '#fff8ec',
    keyIntensity: 1.32,
    keyPosition: [12, 24, 10],
    fillColor: '#d0e3f7',
    fillIntensity: 0.44,
    ceilingLightColor: '#f7f9fc',
    ceilingLightEmissive: '#ffffff',
    ceilingLightEmissiveIntensity: 0.45,
    ceilingFillIntensity: 0.08,
    screenEmissiveColor: '#254d73',
    screenBaseIntensity: 0,
    screenActiveIntensity: 1.05,
    windowTint: '#ffffff',
    overtimeGlowDefault: false,
  },
  sunset: {
    id: 'sunset',
    labelVi: 'Hoàng hôn',
    backgroundColor: '#d9b89c',
    exposure: 1.0,
    hemiSkyColor: '#ffd4a8',
    hemiGroundColor: '#7d6258',
    hemiIntensity: 0.72,
    keyColor: '#ffad66',
    keyIntensity: 1.08,
    keyPosition: [-16, 14, 12],
    fillColor: '#f2b895',
    fillIntensity: 0.35,
    ceilingLightColor: '#fff3df',
    ceilingLightEmissive: '#ffe4b5',
    ceilingLightEmissiveIntensity: 0.78,
    ceilingFillIntensity: 0.28,
    screenEmissiveColor: '#2d5c8a',
    screenBaseIntensity: 0,
    screenActiveIntensity: 1.15,
    windowTint: '#ffd2a6',
    overtimeGlowDefault: false,
  },
  overtime: {
    id: 'overtime',
    labelVi: 'Tăng ca tối',
    backgroundColor: '#172030',
    exposure: 0.98,
    hemiSkyColor: '#546f9e',
    hemiGroundColor: '#242c3b',
    hemiIntensity: 0.58,
    keyColor: '#90b4e8',
    keyIntensity: 0.48,
    keyPosition: [10, 20, 8],
    fillColor: '#4c6d9c',
    fillIntensity: 0.34,
    ceilingLightColor: '#f8fbff',
    ceilingLightEmissive: '#eef5ff',
    ceilingLightEmissiveIntensity: 1.75,
    ceilingFillIntensity: 0.85,
    screenEmissiveColor: '#4d97db',
    screenBaseIntensity: 0.35,
    screenActiveIntensity: 1.55,
    windowTint: '#2b3d5c',
    overtimeGlowDefault: true,
  },
};

export const DEFAULT_LIGHTING_MODE: LightingMode = 'day';

export function getLightingPreset(mode: LightingMode): LightingModePreset {
  return LIGHTING_PRESETS[mode] ?? LIGHTING_PRESETS.day;
}

/**
 * Smart ceiling visibility strictly follows camera mode:
 * - Isometric: hidden (clean dollhouse cutaway)
 * - Third-Person: visible
 * - First-Person: visible
 */
export function isCeilingVisibleForCameraMode(cameraMode: CameraMode): boolean {
  return cameraMode === 'thirdPerson' || cameraMode === 'firstPerson';
}

/**
 * Returns whether a specific desk lamp is currently glowing.
 * Individual desk lamp toggle remains independent of global lighting mode;
 * in overtime mode lamps activate by default unless explicitly switched off.
 */
export function isDeskLampIlluminated(
  lampState: boolean,
  lightingMode: LightingMode,
  manuallyToggled = false,
): boolean {
  if (lightingMode === 'overtime' && !manuallyToggled) {
    return true;
  }
  return lampState;
}

/**
 * Returns whether a workstation monitor should emit bright active glow.
 * Active workstations glow brightly whenever occupied; in overtime mode monitors emit
 * crisp night-office presence while seated desks glow even brighter.
 */
export function isMonitorActivelyGlowing(
  hasSeatedWorker: boolean,
  lightingMode: LightingMode = 'day',
): boolean {
  return hasSeatedWorker || lightingMode === 'overtime';
}
