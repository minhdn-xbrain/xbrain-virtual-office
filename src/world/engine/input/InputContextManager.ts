import type {
  InputContext,
  InputContextSnapshot,
  KeyboardEventLike,
} from './inputTypes';

/**
 * Pure detection of editable DOM elements (works in Node tests and browsers).
 */
export function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
  };
  if (el.isContentEditable === true) return true;
  if (typeof el.tagName === 'string') {
    const tag = el.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      return true;
    }
  }
  if (typeof el.getAttribute === 'function') {
    const role = el.getAttribute('role');
    if (role === 'textbox' || role === 'searchbox' || role === 'combobox') {
      return true;
    }
  }
  return false;
}

/**
 * Detects active IME composition (Vietnamese Telex/VNI, Japanese, Chinese, Korean).
 */
export function isImeComposingEvent(event: KeyboardEventLike): boolean {
  if (event.isComposing === true) return true;
  if (event.key === 'Process' || event.key === 'Dead') return true;
  if (event.keyCode === 229) return true;
  return false;
}

/**
 * Computes the active InputContext according to the strict V1 priority matrix:
 *   Welcome Screen > Text Input / Chat > Mini-game > Modal > Popover / Drawer > World Navigation
 *
 * Note:
 * - When a user is actively typing in an input inside a modal (e.g., Pet nickname),
 *   'text-input' takes precedence over 'minigame'/'modal' so letters never leak,
 *   while Escape still propagates to close the topmost layer.
 * - When chat is open, 'chat' locks all world navigation & shortcuts.
 */
export function resolveInputContext(snapshot: InputContextSnapshot): InputContext {
  if (snapshot.screen !== 'playing') {
    return 'welcome';
  }
  if (snapshot.hasEditableFocus) {
    return snapshot.chatOpen ? 'chat' : 'text-input';
  }
  if (snapshot.hasActiveMinigame) {
    return 'minigame';
  }
  if (snapshot.hasActiveModal) {
    return 'modal';
  }
  if (snapshot.chatOpen) {
    return 'chat';
  }
  if (snapshot.hasActivePopover) {
    return 'popover';
  }
  return 'world';
}

export class InputContextManager {
  private snapshot: InputContextSnapshot = {
    screen: 'title',
    hasActiveMinigame: false,
    hasActiveModal: false,
    chatOpen: false,
    hasEditableFocus: false,
    hasActivePopover: false,
  };

  private listeners = new Set<(context: InputContext) => void>();
  private cachedContext: InputContext = 'welcome';

  public updateSnapshot(patch: Partial<InputContextSnapshot>): InputContext {
    this.snapshot = { ...this.snapshot, ...patch };
    const next = resolveInputContext(this.snapshot);
    if (next !== this.cachedContext) {
      this.cachedContext = next;
      for (const listener of this.listeners) {
        listener(next);
      }
    }
    return next;
  }

  public getSnapshot(): Readonly<InputContextSnapshot> {
    return this.snapshot;
  }

  public getActiveContext(eventTarget?: unknown): InputContext {
    if (eventTarget !== undefined && isEditableEventTarget(eventTarget)) {
      if (this.snapshot.screen !== 'playing') return 'welcome';
      return this.snapshot.chatOpen ? 'chat' : 'text-input';
    }
    return this.cachedContext;
  }

  public isWorldKeyboardAllowed(eventTarget?: unknown): boolean {
    return this.getActiveContext(eventTarget) === 'world';
  }

  public isWorldPointerAllowed(): boolean {
    if (this.snapshot.screen !== 'playing') return false;
    if (this.snapshot.hasActiveModal || this.snapshot.hasActiveMinigame) return false;
    return true;
  }

  public isWheelZoomAllowed(isPointerOverCanvas: boolean): boolean {
    if (!isPointerOverCanvas) return false;
    if (this.snapshot.screen !== 'playing') return false;
    if (
      this.snapshot.hasActiveModal ||
      this.snapshot.hasActiveMinigame ||
      this.snapshot.chatOpen ||
      this.snapshot.hasEditableFocus ||
      this.snapshot.hasActivePopover
    ) {
      return false;
    }
    return true;
  }

  public subscribe(listener: (context: InputContext) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
