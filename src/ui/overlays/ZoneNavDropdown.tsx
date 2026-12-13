import { useId, useLayoutEffect, useRef } from 'react';
import { moveListFocus } from '../shared/moveListFocus';
import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { ChevronDown, MapPin } from 'lucide-react';
import { ZONE_SHORT_LABELS_VI } from '../../world/config/officeContent';
import { OFFICE_MAP_DATA } from '../../world/map/officeMapData';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import { useWorldStore } from '../../world/store/useWorldStore';
import type { ZoneId } from '../../kernel/types/zone';
import { FOCUS_RING, getHudTheme } from '../hud/hudTheme';

const ZONE_IDS: readonly ZoneId[] = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06'];

/**
 * Top-left Quick Zone Navigation dropdown (A01–A06).
 * Teleports cleanly to predefined collision-free zone anchors while preserving held items.
 * Outside-click & Escape dismissal managed centrally by OverlayManager.
 */
export function ZoneNavDropdown() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusLastItem = useRef(false);
  const menuId = useId();
  const currentZone = useWorldStore((s) => s.currentZone);
  const pendingZone = useWorldProjection((s) => s.pendingTravelZone);
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const zoneDropdownOpen = useOfficeOverlayStore((s) => s.zoneDropdownOpen);
  const setZoneDropdownOpen = useOfficeOverlayStore((s) => s.setZoneDropdownOpen);
  const teleportToZone = useWorldStore((s) => s.teleportToZone);

  useLayoutEffect(() => {
    if (!zoneDropdownOpen) return;
    const entries = menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]');
    if (entries?.length) entries[focusLastItem.current ? entries.length - 1 : 0].focus({ preventScroll: true });
  }, [zoneDropdownOpen]);

  const theme = getHudTheme(lightingMode);

  const activeLabel = currentZone ? ZONE_SHORT_LABELS_VI[currentZone.id] : 'Hành lang chính';
  const pendingLabel = pendingZone ? `Đang chuyển đến ${ZONE_SHORT_LABELS_VI[pendingZone]}` : '';

  return (
    <div data-overlay-id="dropdown:zone" className="lg:relative">
      <button
        ref={triggerRef}
        type="button"
        data-testid="zone-nav-trigger"
        aria-expanded={zoneDropdownOpen}
        aria-haspopup="menu"
        aria-controls={zoneDropdownOpen ? menuId : undefined}
        data-overlay-trigger="dropdown:zone"
        onClick={() => {
          focusLastItem.current = false;
          setZoneDropdownOpen(!zoneDropdownOpen);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          focusLastItem.current = event.key === 'ArrowUp';
          setZoneDropdownOpen(true);
        }}
        className={`flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap sm:px-3 ${FOCUS_RING} ${theme.panel} ${theme.buttonIdle}`}
      >
        <MapPin className={`h-3.5 w-3.5 shrink-0 ${theme.isDark ? 'text-amber-400' : 'text-amber-700'}`} />
        <span data-testid="current-zone-label">{activeLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${theme.iconMuted} ${
            zoneDropdownOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <span
        role="status"
        data-testid="zone-nav-pending"
        className={
          pendingZone && !zoneDropdownOpen
            ? `pointer-events-none absolute left-0 top-full z-30 mt-1.5 rounded-lg border px-2 py-1 text-xs ${theme.panelStrong}`
            : 'sr-only'
        }
      >
        {pendingLabel}
      </span>
      {zoneDropdownOpen && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Đi nhanh đến khu vực"
          data-testid="zone-nav-menu"
          onKeyDown={(event) => {
            if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
              triggerRef.current?.focus({ preventScroll: true });
              setZoneDropdownOpen(false);
              return;
            }
            moveListFocus(event, 'button[role="menuitem"]', 'vertical');
          }}
          className={`absolute left-0 top-full z-30 mt-1.5 max-h-[min(22rem,55dvh)] w-56 max-w-[calc(100vw-1.25rem)] overflow-y-auto overscroll-contain rounded-xl border p-1.5 ${theme.panelStrong}`}
        >
          <div className={`px-2.5 py-1 text-[11px] font-semibold ${theme.textMuted}`}>
            {pendingLabel || 'Đi nhanh đến khu vực'}
          </div>
          {ZONE_IDS.map((zId) => {
            const zoneObj = OFFICE_MAP_DATA.zones.find((z) => z.id === zId);
            const isCurrent = currentZone?.id === zId;
            return (
              <button
                key={zId}
                type="button"
                role="menuitem"
                tabIndex={-1}
                data-testid={`zone-nav-item-${zId}`}
                aria-current={isCurrent ? 'location' : undefined}
                onClick={(e) => {
                  if (!teleportToZone(zId)) return;
                  if (e.detail === 0) triggerRef.current?.focus();
                  else e.currentTarget.blur();
                }}
                className={`flex min-h-[34px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${FOCUS_RING} ${
                  isCurrent ? theme.buttonActive : theme.buttonIdle
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: zoneObj?.accentColor ?? '#64748b' }}
                  />
                  <span>{ZONE_SHORT_LABELS_VI[zId]}</span>
                </span>
                {isCurrent && <span className="text-[11px] font-semibold">Hiện tại</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
