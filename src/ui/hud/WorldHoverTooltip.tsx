import { useWorldHoverStore } from '../../world/engine/interaction/worldHoverStore';
import { useWorldStore } from '../../world/store/useWorldStore';
import { getHudTheme } from './hudTheme';

/**
 * Lightweight fixed DOM hover tooltip for raycasted 3D world targets.
 * Zero backdrop-blur over WebGL, clamped within viewport bounds, pointer-events-none.
 */
export function WorldHoverTooltip() {
  const hovered = useWorldHoverStore((s) => s.hovered);
  const lightingMode = useWorldStore((s) => s.lightingMode);

  if (!hovered) return null;

  const theme = getHudTheme(lightingMode);
  const maxX = typeof window !== 'undefined' ? window.innerWidth - 236 : 1040;
  const maxY = typeof window !== 'undefined' ? window.innerHeight - 72 : 640;
  const left = Math.max(12, Math.min(maxX, hovered.screenX + 14));
  const top = Math.max(12, Math.min(maxY, hovered.screenY - 12));

  return (
    <div
      data-testid="world-hover-tooltip"
      className={`pointer-events-none fixed z-30 max-w-[224px] rounded-xl border px-2.5 py-1.5 shadow-md ${theme.panelStrong}`}
      style={{ left, top }}
    >
      <div className={`truncate text-xs font-bold leading-tight ${theme.textPrimary}`}>
        {hovered.labelVi}
      </div>
      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-tight">
        <span
          aria-hidden="true"
          className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${
            hovered.available ? 'bg-[#DF7138]' : 'bg-slate-400'
          }`}
        />
        <span
          className={
            hovered.available
              ? theme.textSecondary
              : theme.isDark
                ? 'text-amber-300'
                : 'text-amber-800'
          }
        >
          {hovered.available
            ? hovered.actionLabelVi
            : hovered.unavailableReasonVi ?? hovered.actionLabelVi}
        </span>
      </div>
    </div>
  );
}
