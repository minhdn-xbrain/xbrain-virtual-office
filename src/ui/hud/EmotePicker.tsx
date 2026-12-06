import { useEffect, useRef } from 'react';
import type { EmoteType } from '../../kernel/types/social';
import { Smile } from 'lucide-react';
import { EMOTES } from '../../world/config/avatars';
import { useWorldStore } from '../../world/store/useWorldStore';
import { useOverlayUiStore } from '../overlay/OverlayManager';
import { FOCUS_RING, getHudTheme } from './hudTheme';

export function EmoteWheel({
  triggerEmote,
  close,
  className = '',
}: {
  triggerEmote: (emote: EmoteType) => void;
  close: () => void;
  className?: string;
}) {
  const theme = getHudTheme(useWorldStore((state) => state.lightingMode));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
  }, []);
  const choose = (emote: EmoteType) => {
    triggerEmote(emote);
    close();
  };
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Chọn biểu cảm nhân vật"
      data-testid="emote-picker-popover"
      className={`pointer-events-auto relative h-56 w-56 rounded-full border shadow-lg ${theme.panelStrong} ${className}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
          return;
        }
        const keyed = EMOTES.find(({ key }) => key === event.key);
        if (keyed) {
          event.preventDefault();
          event.stopPropagation();
          choose(keyed.type);
          return;
        }
        if (!['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const actions = [...(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
        const index = actions.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
        actions[(index + step + actions.length) % actions.length]?.focus();
      }}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Đóng biểu cảm"
        onClick={close}
        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border p-3 ${theme.subSurface}`}
      >
        <Smile size={17} />
      </button>
      {EMOTES.map((emote, index) => {
        const angle = (index / EMOTES.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <button
            key={emote.type}
            type="button"
            role="menuitem"
            data-testid={`emote-btn-${emote.type}`}
            title={`${emote.labelVi} (${emote.key})`}
            aria-label={emote.labelVi}
            aria-keyshortcuts={emote.key}
            style={{ left: `${50 + Math.cos(angle) * 34}%`, top: `${50 + Math.sin(angle) * 34}%` }}
            onClick={() => choose(emote.type)}
            className={`absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full border text-[9px] leading-none ${theme.subSurface} ${theme.buttonIdle} ${FOCUS_RING}`}
          >
            <span aria-hidden className="mb-0.5 text-base" style={{ color: emote.accentColor }}>
              {emote.icon}
            </span>
            {emote.shortVi}
          </button>
        );
      })}
    </div>
  );
}

export function EmotePicker({ triggerEmote }: { triggerEmote: (emote: EmoteType) => void }) {
  const theme = getHudTheme(useWorldStore((state) => state.lightingMode));
  const open = useOverlayUiStore((state) => state.emotePickerOpen);
  const setOpen = useOverlayUiStore((state) => state.setEmotePickerOpen);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="relative">
      <button
        ref={trigger}
        type="button"
        data-testid="emote-picker-trigger"
        data-overlay-trigger="popover:emote"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
        className={`flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 text-xs font-semibold ${FOCUS_RING} ${theme.subSurface}`}
      >
        <Smile size={14} className="shrink-0" /> Biểu cảm
      </button>
      {open && (
        <div data-overlay-id="popover:emote" className="absolute bottom-[calc(100%+8px)] right-0 z-30">
          <EmoteWheel
            triggerEmote={triggerEmote}
            close={() => {
              setOpen(false);
              trigger.current?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}
