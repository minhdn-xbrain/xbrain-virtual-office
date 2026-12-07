import type { ActiveModalType } from '../../kernel/types/world';
import { useIdentityStore } from '../../modules/identity';
import { overlayManager } from './OverlayManager';
import type { FocusableElementLike } from './overlayTypes';
import { useOfficeOverlayStore } from './useOfficeOverlayStore';

const boardOverlay = 'modal:announcements';
const contextTrigger = 'button[data-announcement-trigger]';
const neutralOfficeControl = 'button[data-testid="dock-office-menu-btn"]';

export interface AnnouncementFocusOwner {
  actorId: string | null;
  sessionEpoch: number;
  isPlaying: boolean;
  activeModal: ActiveModalType;
}

export function ownsAnnouncementFocusReturn(
  captured: AnnouncementFocusOwner,
  current: AnnouncementFocusOwner,
): boolean {
  return Boolean(
    captured.isPlaying &&
    captured.actorId &&
    current.actorId === captured.actorId &&
    captured.sessionEpoch === current.sessionEpoch &&
    current.isPlaying &&
    current.activeModal === null,
  );
}

function tryFocusButton(button: HTMLButtonElement | null, selector: string): boolean {
  if (
    !button?.isConnected ||
    !button.matches(selector) ||
    button.disabled ||
    button.closest('[inert], [hidden], [aria-hidden="true"]') ||
    !button.getClientRects().length
  )
    return false;
  button.focus({ preventScroll: true });
  return button.ownerDocument.activeElement === button;
}

let mostRecentPresentation: object | undefined;

/** Capture the real board prompt before the action takes input ownership or blurs it. */
function captureAnnouncementFocusReturn(readOwner: () => AnnouncementFocusOwner): FocusableElementLike | null {
  if (typeof document === 'undefined') return null;
  const captured = readOwner();
  const doc = document;
  const view = doc.defaultView;
  const opener = doc.querySelector<HTMLButtonElement>(contextTrigger);
  const target = opener?.dataset.announcementTrigger;
  const presentation = {};
  mostRecentPresentation = presentation;
  let used = false;

  return {
    focus() {
      if (used || mostRecentPresentation !== presentation) return;
      used = true;
      const stillOwned = () =>
        mostRecentPresentation === presentation &&
        ownsAnnouncementFocusReturn(captured, readOwner()) &&
        !overlayManager.getTopmostOverlay();
      if (!stillOwned()) return;
      const dialog = doc.querySelector('[data-testid="modal-announcements"]');
      const focused = doc.activeElement;
      if (focused && focused !== doc.body && focused !== doc.documentElement && !dialog?.contains(focused)) return;

      const focusContext = () =>
        Boolean(target && opener?.dataset.announcementTrigger === target && tryFocusButton(opener, contextTrigger));
      if (focusContext()) return;

      const neutral = doc.querySelector<HTMLButtonElement>(neutralOfficeControl);
      const focusedNeutral = tryFocusButton(neutral, neutralOfficeControl);
      if (!opener?.isConnected || !target || !view) return;
      // The contextual resolution is obscured while keyboard input belongs to the board.
      // If React kept that precise node, prefer it once eligible; never focus a replacement node.
      const observer = new MutationObserver(() => {
        const active = doc.activeElement;
        if (
          !stillOwned() ||
          !opener.isConnected ||
          (active !== doc.body &&
            active !== doc.documentElement &&
            !(focusedNeutral && active === neutral) &&
            !dialog?.contains(active)) ||
          focusContext()
        )
          stop();
      });
      const stop = () => {
        observer.disconnect();
        view.clearTimeout(bound);
        doc.removeEventListener('keydown', stop, true);
        doc.removeEventListener('pointerdown', stop, true);
      };
      const bound = view.setTimeout(stop, 150);
      doc.addEventListener('keydown', stop, true);
      doc.addEventListener('pointerdown', stop, true);
      observer.observe(doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-announcement-trigger', 'disabled', 'hidden'],
      });
    },
  };
}

export function openAnnouncementBoardOverlay(isPlaying: () => boolean): void {
  const opener = captureAnnouncementFocusReturn(() => {
    const { sessionUser, appearanceEpoch } = useIdentityStore.getState();
    return {
      actorId: sessionUser?.id ?? null,
      sessionEpoch: appearanceEpoch,
      isPlaying: isPlaying(),
      activeModal: useOfficeOverlayStore.getState().activeModal,
    };
  });
  useOfficeOverlayStore.getState().setActiveModal('announcements', opener ?? undefined);
}

/** The board is registered in its layout commit, before a native close can hit stale passive state. */
export function registerAnnouncementOverlay(): boolean {
  const owner = useOfficeOverlayStore.getState();
  if (owner.activeModal !== 'announcements') return false;
  const previousFocus = owner.modalOpener ?? null;
  const existing = overlayManager.getStack().find((entry) => entry.id === boardOverlay);
  if (existing) {
    if (existing.previousFocus === previousFocus) return overlayManager.getTopmostOverlay()?.id === boardOverlay;
    overlayManager.close(boardOverlay, { silent: true, restoreFocus: false });
  }

  overlayManager.open({
    id: boardOverlay,
    kind: 'modal',
    previousFocus,
    dismissPolicy: 'escape-and-backdrop',
    onClose: () => {
      const current = useOfficeOverlayStore.getState();
      if (current.activeModal === 'announcements' && current.modalOpener === owner.modalOpener) {
        current.closeActiveModal();
      }
    },
  });
  return overlayManager.getTopmostOverlay()?.id === boardOverlay;
}

export function dismissAnnouncementOverlay(): boolean {
  const { activeModal, modalOpener } = useOfficeOverlayStore.getState();
  const top = overlayManager.getTopmostOverlay();
  return (
    activeModal === 'announcements' &&
    top?.id === boardOverlay &&
    top.previousFocus === (modalOpener ?? null) &&
    overlayManager.close(boardOverlay)
  );
}
