import type { CameraMode, LightingMode } from '../types/worldTypes';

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
    backgroundColor: '#e4e5e2',
    exposure: 1.03,
    hemiSkyColor: '#e2efff',
    hemiGroundColor: '#a59282',
    hemiIntensity: 0.79,
    keyColor: '#fff1db',
    keyIntensity: 1.52,
    keyPosition: [14, 24, 11],
    fillColor: '#d7e2ea',
    fillIntensity: 0.42,
    ceilingLightColor: '#fafbfd',
    ceilingLightEmissive: '#fffbf2',
    ceilingLightEmissiveIntensity: 0.52,
    ceilingFillIntensity: 0.08,
    screenEmissiveColor: '#254d73',
    screenBaseIntensity: 0.08,
    screenActiveIntensity: 1.05,
    windowTint: '#ffffff',
    overtimeGlowDefault: false,
  },
  sunset: {
    id: 'sunset',
    labelVi: 'Hoàng hôn',
    backgroundColor: '#d6b898',
    exposure: 1.02,
    hemiSkyColor: '#ffd4a3',
    hemiGroundColor: '#785a4d',
    hemiIntensity: 0.7,
    keyColor: '#ffc18b',
    keyIntensity: 1.2,
    keyPosition: [-16, 13, 12],
    fillColor: '#e8b38e',
    fillIntensity: 0.34,
    ceilingLightColor: '#fff2db',
    ceilingLightEmissive: '#ffe2ad',
    ceilingLightEmissiveIntensity: 0.92,
    ceilingFillIntensity: 0.34,
    screenEmissiveColor: '#2d5c8a',
    screenBaseIntensity: 0.14,
    screenActiveIntensity: 1.2,
    windowTint: '#ffd0a0',
    overtimeGlowDefault: false,
  },
  overtime: {
    id: 'overtime',
    labelVi: 'Tăng ca tối',
    backgroundColor: '#151e2c',
    exposure: 1.02,
    hemiSkyColor: '#5672a3',
    hemiGroundColor: '#554137',
    hemiIntensity: 0.56,
    keyColor: '#8eb2e6',
    keyIntensity: 0.44,
    keyPosition: [10, 20, 8],
    fillColor: '#4a6a99',
    fillIntensity: 0.3,
    ceilingLightColor: '#fff8ec',
    ceilingLightEmissive: '#ffedd1',
    ceilingLightEmissiveIntensity: 1.53,
    ceilingFillIntensity: 0.96,
    screenEmissiveColor: '#4c94d8',
    screenBaseIntensity: 0.48,
    screenActiveIntensity: 1.38,
    windowTint: '#263854',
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
