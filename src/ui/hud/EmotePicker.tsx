import type { EmoteType } from '../../kernel/types/social';
import { Smile } from 'lucide-react';
import { EMOTES } from '../../world/config/avatars';
import { useWorldStore } from '../../world/store/useWorldStore';
import { useOverlayUiStore } from '../overlay/OverlayManager';
import { FOCUS_RING, getHudTheme } from './hudTheme';

/**
 * Compact Emote Picker trigger & popover replacing the 4 permanently exposed emote buttons.
 * Legacy 1-4 keyboard shortcuts remain active in InputManager.
 */
export function EmotePicker({ triggerEmote }: { triggerEmote: (emote: EmoteType) => void }) {
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const open = useOverlayUiStore((s) => s.emotePickerOpen);
  const setOpen = useOverlayUiStore((s) => s.setEmotePickerOpen);

  const theme = getHudTheme(lightingMode);

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="emote-picker-trigger"
        data-overlay-trigger="popover:emote"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Mở bảng biểu cảm"
        title="Biểu cảm (Phím 1–4)"
        onClick={(e) => {
          setOpen(!open);
          e.currentTarget.blur();
        }}
        className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
          open
            ? `border-transparent ${theme.accentActive}`
            : `${theme.subSurface} ${theme.buttonIdle}`
        }`}
      >
        <Smile className="h-3.5 w-3.5 shrink-0" />
        <span>Biểu cảm</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Chọn biểu cảm nhân vật"
          data-overlay-id="popover:emote"
          data-testid="emote-picker-popover"
          className={`pointer-events-auto absolute bottom-[calc(100%+8px)] right-0 z-30 w-[204px] rounded-xl border p-2 ${theme.panelStrong}`}
        >
          <div className={`mb-1.5 flex items-center justify-between px-1 text-[10px] font-bold uppercase tracking-wide ${theme.textMuted}`}>
            <span>Biểu cảm nhanh</span>
            <span>Phím 1–4</span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {EMOTES.map((emote) => (
              <button
                key={emote.type}
                type="button"
                role="menuitem"
                data-testid={`emote-btn-${emote.type}`}
                onClick={(e) => {
                  triggerEmote(emote.type);
                  setOpen(false);
                  e.currentTarget.blur();
                }}
                className={`flex min-h-[34px] items-center justify-between rounded-lg border px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${theme.subSurface} ${theme.buttonIdle}`}
              >
                <span>{emote.shortVi}</span>
                <kbd className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold ${theme.kbd}`}>
                  {emote.key}
                </kbd>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
