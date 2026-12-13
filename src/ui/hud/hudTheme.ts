import type { LightingMode } from '../../world/types/worldTypes';

export interface HudThemeClasses {
  isDark: boolean;
  panel: string;
  panelStrong: string;
  borderDivider: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  buttonIdle: string;
  buttonActive: string;
  accentActive: string;
  kbd: string;
  input: string;
  subSurface: string;
  iconMuted: string;
  dividerBar: string;
}

const LIGHT_THEME: HudThemeClasses = {
  isDark: false,
  panel: 'border-[#D8BB8E]/80 bg-office-surface/95 text-slate-900 shadow-sm',
  panelStrong: 'border-[#D8BB8E] bg-office-surface text-slate-900 shadow-xl',
  borderDivider: 'border-slate-200/90',
  textPrimary: 'text-slate-900',
  textSecondary: 'text-slate-700',
  textMuted: 'text-[#626568]',
  buttonIdle: 'text-slate-700 hover:bg-[#EFE7DA] hover:text-slate-950',
  buttonActive: 'bg-office-ink text-white shadow-sm',
  accentActive: 'bg-office-action text-white shadow-sm',
  kbd: 'bg-slate-200/90 text-slate-800',
  input: 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-500 focus:border-[#DF7138]',
  subSurface: 'border-slate-200 bg-white text-slate-800',
  iconMuted: 'text-[#626568]',
  dividerBar: 'bg-[#D8BB8E]/70',
};

const OVERTIME_THEME: HudThemeClasses = {
  isDark: true,
  panel: 'border-slate-600/90 bg-slate-900/95 text-slate-50 shadow-md',
  panelStrong: 'border-slate-600 bg-slate-900 text-slate-50 shadow-2xl',
  borderDivider: 'border-slate-700/90',
  textPrimary: 'text-slate-50',
  textSecondary: 'text-slate-200',
  textMuted: 'text-slate-300',
  buttonIdle: 'text-slate-200 hover:bg-slate-800 hover:text-white',
  buttonActive: 'bg-sky-600 text-white shadow-sm',
  accentActive: 'bg-office-action text-white shadow-sm',
  kbd: 'bg-slate-800 text-slate-100 border border-slate-600/80',
  input: 'border-slate-600 bg-slate-950 text-slate-50 placeholder:text-slate-400 focus:border-[#DF7138]',
  subSurface: 'border-slate-700 bg-slate-800/95 text-slate-100',
  iconMuted: 'text-slate-300',
  dividerBar: 'bg-slate-700',
};

/**
 * Returns WCAG 2.2 AA (>= 4.5:1 light, >= 7:1 dark) surface and typography classes
 * tuned for Ban ngày / Hoàng hôn and Tăng ca tối without backdrop-blur over WebGL.
 */
export function getHudTheme(lightingMode: LightingMode): HudThemeClasses {
  return lightingMode === 'overtime' ? OVERTIME_THEME : LIGHT_THEME;
}

export const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DF7138] focus-visible:ring-offset-1';
