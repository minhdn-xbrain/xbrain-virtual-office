import type { GraphicsQuality } from '../../kernel/types/world';

export interface GraphicsPresetConfig {
  id: GraphicsQuality;
  labelVi: string;
  dpr: [number, number] | number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  particleDensity: number; // 0..1
  petAnimLod: 'minimal' | 'standard' | 'full';
  decorativeDetailRatio: number; // 0.4 | 0.75 | 1.0
  ambientAnimationLevel: number; // 0.2 | 0.65 | 1.0
  contactShadowsEnabled: boolean;
  microDetailsVisible: boolean;
}
