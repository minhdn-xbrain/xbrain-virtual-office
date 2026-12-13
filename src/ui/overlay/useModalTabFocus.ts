import { useEffect, type RefObject } from 'react';
import { overlayManager } from './OverlayManager';
import type { OverlayId } from './overlayTypes';

const dialogSelector = 'dialog, [role="dialog"], [role="alertdialog"]';
const tabStopSelector = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

export function useModalTabFocus(overlayId: OverlayId, dialogRef: RefObject<HTMLElement | null>, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    const containTab = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (
        !dialog ||
        event.key !== 'Tab' ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.isComposing
      ) {
        return;
      }
      const topmost = overlayManager.getTopmostOverlay();
      if (topmost && topmost.id !== overlayId) return;

      const active = document.activeElement;
      const activeDialog = active?.closest(dialogSelector);
      if (activeDialog && activeDialog !== dialog && dialog.contains(activeDialog)) return;

      // Different tabs and disabled controls can change which elements are first and last.
      const stops = Array.from(dialog.querySelectorAll<HTMLElement>(tabStopSelector)).filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(':disabled') &&
          !element.closest('[inert]') &&
          element.closest(dialogSelector) === dialog &&
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility === 'visible',
      );
      const first = stops[0];
      const last = stops[stops.length - 1];
      const focusLost = active === dialog || !dialog.contains(active);
      const atEdge = event.shiftKey ? active === first : active === last;
      if (focusLost || atEdge || !first) {
        event.preventDefault();
        ((event.shiftKey ? last : first) ?? dialog).focus();
      }
    };
    // Listen on document so Tab is handled even when a removed control leaves focus on body.
    document.addEventListener('keydown', containTab);
    return () => document.removeEventListener('keydown', containTab);
  }, [dialogRef, enabled, overlayId]);
}
