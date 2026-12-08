import { BRAND } from '../../kernel/config/brand';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { HelpCircle, Keyboard, X } from 'lucide-react';
import {
  buildControlsHelpRows,
  INPUT_CATEGORY_LABELS_VI,
  INPUT_CATEGORY_ORDER,
} from '../../world/engine/input/inputBindings';
import { useWorldStore } from '../../world/store/useWorldStore';
import { useOverlayUiStore } from '../overlay/OverlayManager';
import { FOCUS_RING, getHudTheme } from './hudTheme';

/**
 * Compact bottom-right `?` Controls Help button + on-demand Controls Help modal
 * dynamically generated from the centralized InputBindings registry.
 */
export function ControlsHelp() {
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const open = useOverlayUiStore((s) => s.controlsHelpOpen);
  const setOpen = useOverlayUiStore((s) => s.setControlsHelpOpen);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;

    const active = document.activeElement;
    const opener = openerRef.current ?? (active instanceof HTMLElement ? active : null);
    const trigger = triggerRef.current;
    dialog.showModal();
    closeRef.current?.focus();

    return () => {
      dialog.close();
      openerRef.current = null;
      const returnTarget = opener?.isConnected && opener !== document.body ? opener : trigger;
      returnTarget?.focus({ preventScroll: true });
    };
  }, [open]);

  const theme = getHudTheme(lightingMode);
  const groupedRows = useMemo(() => buildControlsHelpRows(), []);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-testid="controls-help-trigger"
        aria-label="Hướng dẫn điều khiển (Phím ?)"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Hướng dẫn điều khiển (?)"
        onClick={(e) => {
          openerRef.current = e.currentTarget;
          setOpen(true);
        }}
        className={`pointer-events-auto flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${FOCUS_RING} ${
          open ? `border-transparent ${theme.accentActive}` : `${theme.panel} ${theme.buttonIdle}`
        }`}
      >
        <HelpCircle className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">Hướng dẫn</span>
        <kbd
          className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] font-bold ${open ? 'bg-white/20 text-white' : theme.kbd}`}
        >
          ?
        </kbd>
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          aria-label={`Hướng dẫn điều khiển ${BRAND.name}`}
          data-overlay-id="modal:controlsHelp"
          data-testid="controls-help-modal"
          className="pointer-events-auto fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-[780px] rounded-2xl bg-transparent backdrop:bg-slate-950/55"
          onCancel={(e) => {
            e.preventDefault();
            setOpen(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Tab') return;
            if (e.shiftKey && e.target === closeRef.current) {
              e.preventDefault();
              bodyRef.current?.focus();
            } else if (!e.shiftKey && e.target === bodyRef.current) {
              e.preventDefault();
              closeRef.current?.focus();
            }
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setOpen(false);
            }
          }}
        >
          <div className={`flex max-h-[88dvh] flex-col overflow-hidden rounded-2xl border ${theme.panelStrong}`}>
            {/* Header */}
            <div className={`flex items-center justify-between border-b px-4 py-3 ${theme.borderDivider}`}>
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#DF7138] text-white">
                  <Keyboard className="h-4 w-4" />
                </div>
                <div>
                  <h2 className={`text-sm font-bold ${theme.textPrimary}`}>Hướng dẫn điều khiển &amp; Phím tắt</h2>
                  <p className={`text-[11px] ${theme.textMuted}`}>
                    Mọi thao tác chính đều hỗ trợ cả chuột trực tiếp và phím tắt nhanh
                  </p>
                </div>
              </div>
              <button
                ref={closeRef}
                type="button"
                data-testid="controls-help-close-btn"
                aria-label="Đóng hướng dẫn điều khiển"
                onClick={() => setOpen(false)}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${FOCUS_RING} ${theme.buttonIdle}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body: Generated directly from DEFAULT_KEY_BINDINGS + MOUSE_CONTROL_DOCS */}
            <div
              ref={bodyRef}
              tabIndex={0}
              role="region"
              aria-label="Danh sách phím tắt"
              className="grid grid-cols-1 gap-3 overflow-y-auto p-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#DF7138] sm:grid-cols-2"
            >
              {INPUT_CATEGORY_ORDER.map((category) => {
                const rows = groupedRows[category];
                if (!rows || rows.length === 0) return null;
                return (
                  <section
                    key={category}
                    className={`rounded-xl border p-2.5 ${
                      category === 'interface' ? 'sm:col-span-2' : ''
                    } ${theme.subSurface}`}
                  >
                    <h3 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#DF7138]">
                      {INPUT_CATEGORY_LABELS_VI[category]}
                    </h3>
                    <div className={category === 'interface' ? 'grid grid-cols-1 gap-2 sm:grid-cols-3' : 'space-y-1.5'}>
                      {rows.map((row) => (
                        <div key={row.id} className="flex items-start justify-between gap-2 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className={`font-semibold leading-snug ${theme.textPrimary}`}>{row.labelVi}</div>
                            <div className={`text-[11px] leading-snug ${theme.textMuted}`}>{row.descriptionVi}</div>
                          </div>
                          <kbd
                            className={`font-mono-num shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${theme.kbd}`}
                          >
                            {row.inputVi}
                          </kbd>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
