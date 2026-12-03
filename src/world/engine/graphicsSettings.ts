import type { GraphicsPresetConfig } from '../types/graphics';
import type { GraphicsQuality } from '../../kernel/types/world';

export const GRAPHICS_QUALITY_ORDER: readonly GraphicsQuality[] = ['low', 'medium', 'high'];

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPresetConfig> = {
  low: {
    id: 'low',
    labelVi: 'Thấp',
    dpr: 1,
    shadowsEnabled: false,
    shadowMapSize: 512,
    particleDensity: 0.2,
    petAnimLod: 'minimal',
    decorativeDetailRatio: 0.4,
    ambientAnimationLevel: 0.2,
    contactShadowsEnabled: false,
    microDetailsVisible: false,
  },
  medium: {
    id: 'medium',
    labelVi: 'Trung bình',
    dpr: [1, 1.35],
    shadowsEnabled: true,
    shadowMapSize: 1024,
    particleDensity: 0.65,
    petAnimLod: 'standard',
    decorativeDetailRatio: 0.75,
    ambientAnimationLevel: 0.65,
    contactShadowsEnabled: true,
    microDetailsVisible: true,
  },
  high: {
    id: 'high',
    labelVi: 'Cao',
    dpr: [1, 2],
    shadowsEnabled: true,
    shadowMapSize: 2048,
    particleDensity: 1.0,
    petAnimLod: 'full',
    decorativeDetailRatio: 1.0,
    ambientAnimationLevel: 1.0,
    contactShadowsEnabled: true,
    microDetailsVisible: true,
  },
};

export const DEFAULT_GRAPHICS_QUALITY: GraphicsQuality = 'medium';

export function getGraphicsPreset(quality: GraphicsQuality): GraphicsPresetConfig {
  return GRAPHICS_PRESETS[quality] ?? GRAPHICS_PRESETS.medium;
}

export function isValidGraphicsQuality(value: unknown): value is GraphicsQuality {
  return value === 'low' || value === 'medium' || value === 'high';
}
