import { create } from 'zustand';
import type {
  FocusableElementLike,
  OverlayDescriptor,
  OverlayDismissPolicy,
  OverlayId,
  OverlayKind,
  OverlaySnapshot,
} from './overlayTypes';

function allowsEscape(policy: OverlayDismissPolicy): boolean {
  return policy === 'escape' || policy === 'escape-and-outside-click' || policy === 'escape-and-backdrop';
}

function allowsOutsideClick(policy: OverlayDismissPolicy): boolean {
  return policy === 'outside-click' || policy === 'escape-and-outside-click';
}

function allowsBackdropClick(policy: OverlayDismissPolicy): boolean {
  return policy === 'backdrop-click' || policy === 'escape-and-backdrop';
}

function isTransientPopoverKind(kind: OverlayKind): boolean {
  return kind === 'popover' || kind === 'dropdown' || kind === 'character-card' || kind === 'drawer';
}

function captureCurrentFocus(): FocusableElementLike | null {
  if (typeof document === 'undefined') return null;
  const active = document.activeElement;
  if (active && typeof (active as HTMLElement).focus === 'function') {
    return active as HTMLElement;
  }
  return null;
}

function restoreFocusSafe(el: FocusableElementLike | null | undefined): void {
  if (!el || typeof el.focus !== 'function') return;
  if (el.isConnected === false) return;
  try {
    el.focus();
  } catch {
    // Ignore focus restoration errors on detached/hidden elements
  }
}

/**
 * Unified Overlay Manager enforcing single-source-of-truth layer stacking,
 * mutual exclusion, single-layer Escape dismissal, outside-click policies,
 * and safe focus restoration.
 *
 * Pure class with zero React dependency for direct Node unit testing.
 */
export class OverlayManager {
  private stack: OverlayDescriptor[] = [];
  private listeners = new Set<(snapshot: OverlaySnapshot) => void>();

  public getStack(): readonly OverlayDescriptor[] {
    return this.stack;
  }

  public isOpen(id: OverlayId): boolean {
    return this.stack.some((entry) => entry.id === id);
  }

  public getTopmostOverlay(): OverlayDescriptor | null {
    return this.stack.length > 0 ? this.stack[this.stack.length - 1] : null;
  }

  public hasActiveModal(): boolean {
    return this.stack.some((entry) => entry.kind === 'modal');
  }

  public hasActiveChat(): boolean {
    return this.stack.some((entry) => entry.kind === 'chat');
  }

  public hasActivePopover(): boolean {
    return this.stack.some((entry) => isTransientPopoverKind(entry.kind));
  }

  public isWorldInputBlocked(): boolean {
    return this.stack.some(
      (entry) => entry.blocksWorldInput === true || entry.kind === 'modal' || entry.kind === 'chat',
    );
  }

  public getSnapshot(): OverlaySnapshot {
    const topmost = this.getTopmostOverlay();
    return {
      stack: [...this.stack],
      topmostId: topmost?.id ?? null,
      hasModal: this.hasActiveModal(),
      hasChat: this.hasActiveChat(),
      hasPopover: this.hasActivePopover(),
      blocksWorldInput: this.isWorldInputBlocked(),
    };
  }

  public subscribe(listener: (snapshot: OverlaySnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Opens or brings an overlay to the top of the stack while enforcing
   * mutual exclusion rules between modals and transient popovers.
   */
  public open(descriptor: OverlayDescriptor): void {
    const existingIndex = this.stack.findIndex((e) => e.id === descriptor.id);
    const previousFocus =
      descriptor.previousFocus !== undefined
        ? descriptor.previousFocus
        : existingIndex >= 0
          ? this.stack[existingIndex].previousFocus
          : captureCurrentFocus();

    const closedCallbacks: Array<() => void> = [];

    if (descriptor.kind === 'modal') {
      // Opening a modal dismisses any other modals, popovers, dropdowns, character cards, and chat
      for (const entry of this.stack) {
        if (entry.id !== descriptor.id && entry.onClose) {
          closedCallbacks.push(entry.onClose);
        }
      }
      this.stack = [];
    } else if (isTransientPopoverKind(descriptor.kind)) {
      // Popovers / dropdowns / character cards are mutually exclusive with each other
      const kept: OverlayDescriptor[] = [];
      for (const entry of this.stack) {
        if (entry.id === descriptor.id) continue;
        if (isTransientPopoverKind(entry.kind)) {
          if (entry.onClose) closedCallbacks.push(entry.onClose);
          continue;
        }
        kept.push(entry);
      }
      this.stack = kept;
    } else if (descriptor.kind === 'chat') {
      // Chat opens on top without destroying an underlying popover/card,
      // so Escape closes chat first and leaves lower layers untouched.
      this.stack = this.stack.filter((e) => e.id !== descriptor.id);
    }

    this.stack.push({
      ...descriptor,
      blocksWorldInput: descriptor.blocksWorldInput ?? (descriptor.kind === 'modal' || descriptor.kind === 'chat'),
      previousFocus,
    });

    for (const cb of closedCallbacks) {
      cb();
    }
    this.emit();
  }

  /**
   * Closes a specific overlay by ID. Safe/idempotent if already closed.
   */
  public close(id: OverlayId, options?: { restoreFocus?: boolean; silent?: boolean }): boolean {
    const idx = this.stack.findIndex((e) => e.id === id);
    if (idx < 0) return false;

    const [removed] = this.stack.splice(idx, 1);

    if (!options?.silent && removed.onClose) {
      removed.onClose();
    }
    if (options?.restoreFocus !== false && this.stack.length === 0) {
      restoreFocusSafe(removed.previousFocus);
    }

    this.emit();
    return true;
  }

  /**
   * Closes ONLY the single topmost overlay if its dismissPolicy permits Escape.
   * Returns the closed OverlayId or null if nothing was closed.
   */
  public closeTopmostByEscape(): OverlayId | null {
    const topmost = this.getTopmostOverlay();
    if (!topmost) return null;
    if (!allowsEscape(topmost.dismissPolicy)) return null;

    this.stack.pop();
    if (topmost.onClose) {
      topmost.onClose();
    }
    if (this.stack.length === 0) {
      restoreFocusSafe(topmost.previousFocus);
    }
    this.emit();
    return topmost.id;
  }

  /**
   * Dismisses the topmost overlay if it accepts outside-click and the click
   * did not land inside any exempted overlay ID.
   */
  public handleOutsideClick(insideOverlayIds: ReadonlySet<string>): OverlayId | null {
    const topmost = this.getTopmostOverlay();
    if (!topmost) return null;
    if (!allowsOutsideClick(topmost.dismissPolicy)) return null;
    if (insideOverlayIds.has(topmost.id)) return null;

    this.stack.pop();
    if (topmost.onClose) {
      topmost.onClose();
    }
    this.emit();
    return topmost.id;
  }

  /**
   * Dismisses a specific overlay via backdrop click if allowed by its policy.
   */
  public handleBackdropClick(id: OverlayId): boolean {
    const entry = this.stack.find((e) => e.id === id);
    if (!entry) return false;
    if (!allowsBackdropClick(entry.dismissPolicy)) return false;
    return this.close(id);
  }

  /**
   * Clears every open overlay (e.g. returning to Welcome screen).
   */
  public clearAll(options?: { silent?: boolean }): void {
    if (this.stack.length === 0) return;
    const removed = [...this.stack];
    this.stack = [];
    if (!options?.silent) {
      for (let i = removed.length - 1; i >= 0; i -= 1) {
        removed[i].onClose?.();
      }
    }
    this.emit();
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

export const overlayManager = new OverlayManager();

/**
 * Lightweight UI store for popovers and the help dialog
 * (Settings Popover, Emote Picker, Controls Help modal) coordinated with OverlayManager.
 */
interface OverlayUiStoreState {
  settingsPopoverOpen: boolean;
  emotePickerOpen: boolean;
  officeMenuOpen: boolean;
  officeMenuOpener: FocusableElementLike | null;
  controlsHelpOpen: boolean;
  setSettingsPopoverOpen: (open: boolean) => void;
  setEmotePickerOpen: (open: boolean) => void;
  setOfficeMenuOpen: (open: boolean, opener?: FocusableElementLike) => void;
  setControlsHelpOpen: (open: boolean) => void;
  closeAllUiPopovers: () => void;
}

export const useOverlayUiStore = create<OverlayUiStoreState>((set) => ({
  settingsPopoverOpen: false,
  emotePickerOpen: false,
  officeMenuOpen: false,
  officeMenuOpener: null,
  controlsHelpOpen: false,

  setSettingsPopoverOpen: (open) => {
    set({
      settingsPopoverOpen: open,
      ...(open ? { emotePickerOpen: false, officeMenuOpen: false, officeMenuOpener: null } : {}),
    });
  },

  setEmotePickerOpen: (open) => {
    set({
      emotePickerOpen: open,
      ...(open ? { settingsPopoverOpen: false, officeMenuOpen: false, officeMenuOpener: null } : {}),
    });
  },

  setOfficeMenuOpen: (open, opener) => {
    set({
      officeMenuOpen: open,
      officeMenuOpener: open ? (opener ?? null) : null,
      ...(open ? { settingsPopoverOpen: false, emotePickerOpen: false } : {}),
    });
  },

  setControlsHelpOpen: (open) => {
    set({
      controlsHelpOpen: open,
      ...(open
        ? { settingsPopoverOpen: false, emotePickerOpen: false, officeMenuOpen: false, officeMenuOpener: null }
        : {}),
    });
  },

  closeAllUiPopovers: () => {
    set({
      settingsPopoverOpen: false,
      emotePickerOpen: false,
      officeMenuOpen: false,
      officeMenuOpener: null,
      controlsHelpOpen: false,
    });
  },
}));
