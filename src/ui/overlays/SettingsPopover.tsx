import { setGraphicsQuality } from '../../app/officeSession';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import {
  HelpCircle,
  Moon,
  RotateCcw,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GRAPHICS_QUALITY_ORDER } from '../../world/engine/graphicsSettings';
import { LIGHTING_MODE_ORDER, LIGHTING_PRESETS } from '../../world/engine/lighting';
import { useWorldStore } from '../../world/store/useWorldStore';
import type { LightingMode } from '../../world/types/worldTypes';
import type { GraphicsQuality } from '../../kernel/types/world';
import { useOverlayUiStore } from '../overlay/OverlayManager';
import { FOCUS_RING, getHudTheme } from '../hud/hudTheme';

function LightingIcon({ mode }: { mode: LightingMode }) {
  if (mode === 'day') return <Sun className="h-3.5 w-3.5 shrink-0" />;
  if (mode === 'sunset') return <Sunset className="h-3.5 w-3.5 shrink-0" />;
  return <Moon className="h-3.5 w-3.5 shrink-0" />;
}

const GRAPHICS_SHORT_LABEL: Record<GraphicsQuality, string> = {
  low: 'Thấp',
  medium: 'Trung bình',
  high: 'Cao',
};

/**
 * Top-Right Settings Popover consolidating Graphics Quality, Lighting Mode
 * (available at every viewport breakpoint), Audio toggle, Reset Camera Zoom,
 * and Controls Help shortcut. Coordinated via OverlayManager (`popover:settings`).
 */
export function SettingsPopover() {
  const open = useOverlayUiStore((s) => s.settingsPopoverOpen);
  const setControlsHelpOpen = useOverlayUiStore((s) => s.setControlsHelpOpen);
  const setSettingsPopoverOpen = useOverlayUiStore((s) => s.setSettingsPopoverOpen);

  const lightingMode = useWorldStore((s) => s.lightingMode);
  const setLightingMode = useWorldStore((s) => s.setLightingMode);
  const audioEnabled = useWorldStore((s) => s.audioEnabled);
  const toggleAudio = useWorldStore((s) => s.toggleAudio);
  const resetCameraZoom = useWorldStore((s) => s.resetCameraZoom);

  const graphicsQuality = useWorldProjection((s) => s.graphicsQuality);
  
  if (!open) return null;

  const theme = getHudTheme(lightingMode);

  return (
    <div
      role="dialog"
      aria-label="Cài đặt hiển thị và âm thanh"
      data-overlay-id="popover:settings"
      data-testid="settings-popover"
      className={`pointer-events-auto absolute right-0 top-[calc(100%+8px)] z-30 w-[316px] rounded-xl border p-3.5 ${theme.panelStrong}`}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className={`text-xs font-bold uppercase tracking-wide ${theme.textPrimary}`}>
          Cài đặt nhanh
        </h2>
        <span className={`text-[10px] font-medium ${theme.textMuted}`}>Văn phòng 3D</span>
      </div>

      {/* Lighting Mode — always accessible on 1280×720 and 1440×900 with zero truncation */}
      <div className="mb-3">
        <div className={`mb-1.5 text-[11px] font-semibold ${theme.textSecondary}`}>
          Ánh sáng văn phòng
        </div>
        <div
          role="group"
          aria-label="Chế độ ánh sáng văn phòng"
          className="grid grid-cols-3 gap-1.5"
        >
          {LIGHTING_MODE_ORDER.map((mode) => {
            const active = lightingMode === mode;
            const label = LIGHTING_PRESETS[mode].labelVi;
            return (
              <button
                key={mode}
                type="button"
                data-testid={`lighting-btn-${mode}`}
                aria-pressed={active}
                onClick={(e) => {
                  setLightingMode(mode);
                  e.currentTarget.blur();
                }}
                className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
                  active
                    ? `border-transparent ${theme.accentActive}`
                    : `${theme.subSurface} ${theme.buttonIdle}`
                }`}
              >
                <LightingIcon mode={mode} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Graphics Quality */}
      <div className="mb-3">
        <div className={`mb-1.5 text-[11px] font-semibold ${theme.textSecondary}`}>
          Chất lượng đồ họa
        </div>
        <div
          role="group"
          aria-label="Chất lượng đồ họa 3D"
          data-testid="graphics-quality-selector"
          className="grid grid-cols-3 gap-1"
        >
          {GRAPHICS_QUALITY_ORDER.map((presetId) => {
            const active = graphicsQuality === presetId;
            return (
              <button
                key={presetId}
                type="button"
                data-testid={`graphics-preset-${presetId}`}
                aria-pressed={active}
                onClick={(e) => {
                  setGraphicsQuality(presetId);
                  e.currentTarget.blur();
                }}
                className={`min-h-[32px] rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
                  active
                    ? `border-transparent ${theme.accentActive}`
                    : `${theme.subSurface} ${theme.buttonIdle}`
                }`}
              >
                {GRAPHICS_SHORT_LABEL[presetId]}
              </button>
            );
          })}
        </div>
      </div>

      <div className={`my-2.5 h-px ${theme.dividerBar}`} />

      {/* Audio & Camera Reset & Help */}
      <div className="space-y-1.5">
        <button
          type="button"
          data-testid="audio-toggle-btn"
          aria-pressed={audioEnabled}
          onClick={(e) => {
            toggleAudio();
            e.currentTarget.blur();
          }}
          className={`flex min-h-[34px] w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${theme.subSurface} ${theme.buttonIdle}`}
        >
          <span className="flex items-center gap-2">
            {audioEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#DF7138]" />
            ) : (
              <VolumeX className={`h-3.5 w-3.5 ${theme.iconMuted}`} />
            )}
            <span>Âm thanh hiệu ứng</span>
          </span>
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              audioEnabled
                ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-500/15 text-slate-500'
            }`}
          >
            {audioEnabled ? 'Đang bật' : 'Đang tắt'}
          </span>
        </button>

        <button
          type="button"
          data-testid="reset-camera-zoom-btn"
          onClick={(e) => {
            resetCameraZoom();
            e.currentTarget.blur();
          }}
          className={`flex min-h-[34px] w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${theme.subSurface} ${theme.buttonIdle}`}
        >
          <RotateCcw className={`h-3.5 w-3.5 ${theme.iconMuted}`} />
          <span>Đặt lại thu phóng camera</span>
        </button>

        <button
          type="button"
          data-testid="settings-open-controls-help-btn"
          onClick={(e) => {
            setSettingsPopoverOpen(false);
            setControlsHelpOpen(true);
            e.currentTarget.blur();
          }}
          className={`flex min-h-[34px] w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${FOCUS_RING} ${theme.subSurface} ${theme.buttonIdle}`}
        >
          <span className="flex items-center gap-2">
            <HelpCircle className={`h-3.5 w-3.5 ${theme.iconMuted}`} />
            <span>Hướng dẫn điều khiển</span>
          </span>
          <kbd className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold ${theme.kbd}`}>
            ?
          </kbd>
        </button>
      </div>
    </div>
  );
}
