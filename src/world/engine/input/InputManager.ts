import { DEFAULT_KEY_BINDINGS } from './inputBindings';
import { InputContextManager, isImeComposingEvent } from './InputContextManager';
import type {
  InputCommand,
  InputCommandHandler,
  InputContext,
  InputContextSnapshot,
  InputScopeHandler,
  KeyBindingDefinition,
  KeyboardEventLike,
  RegisteredInputScope,
} from './inputTypes';

function normalizeKey(key: unknown): string | null {
  if (typeof key !== 'string' || key.length === 0) return null;
  return key.toLowerCase();
}

function isNativeActivationKey(key: string, target: unknown): boolean {
  if ((key !== 'enter' && key !== ' ') || !target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; hasAttribute?: (name: string) => boolean };
  if (typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toUpperCase();
  return (
    tag === 'BUTTON' || tag === 'SUMMARY' || (tag === 'A' && key === 'enter' && el.hasAttribute?.('href') === true)
  );
}

export interface HeldMovementState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
}

export interface HeldCameraRotationState {
  rotateLeft: boolean;
  rotateRight: boolean;
}

/**
 * Centralized keyboard input manager for XBrain Office Interaction Framework.
 *
 * Responsibilities:
 * - Single authoritative router for keydown/keyup/blur/visibility events.
 * - Enforces InputContext priority (Modal/Minigame > Chat/Text-Input > Popover > World).
 * - Guards against IME composition, browser modifier shortcuts (Ctrl/Meta/Alt),
 *   and key-repeat on one-shot commands.
 * - Tracks held movement & camera rotation keys cleanly and clears on blur/context lock.
 * - Supports scoped handlers (e.g. Snake / Tetris) without components attaching raw window listeners.
 */
export class InputManager {
  public readonly contextManager: InputContextManager;
  private bindings: KeyBindingDefinition[];
  private commandHandlers = new Map<InputCommand, Set<InputCommandHandler>>();
  private scopes: RegisteredInputScope[] = [];
  private heldCommands = new Set<InputCommand>();
  private heldKeysByCommand = new Map<InputCommand, Set<string>>();

  constructor(bindings: readonly KeyBindingDefinition[] = DEFAULT_KEY_BINDINGS, contextManager?: InputContextManager) {
    this.bindings = [...bindings];
    this.contextManager = contextManager ?? new InputContextManager();

    // Clear held keys immediately whenever leaving 'world' context
    this.contextManager.subscribe((nextCtx) => {
      if (nextCtx !== 'world') {
        this.clearHeldKeys();
      }
    });
  }

  public getBindings(): readonly KeyBindingDefinition[] {
    return this.bindings;
  }

  public setBindings(nextBindings: readonly KeyBindingDefinition[]): void {
    this.bindings = [...nextBindings];
    this.clearHeldKeys();
  }

  public updateContext(patch: Partial<InputContextSnapshot>): InputContext {
    return this.contextManager.updateSnapshot(patch);
  }

  public getActiveContext(target?: unknown): InputContext {
    return this.contextManager.getActiveContext(target);
  }

  public onCommand(command: InputCommand, handler: InputCommandHandler): () => void {
    let set = this.commandHandlers.get(command);
    if (!set) {
      set = new Set<InputCommandHandler>();
      this.commandHandlers.set(command, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
      if (set && set.size === 0) {
        this.commandHandlers.delete(command);
      }
    };
  }

  public registerScope(id: string, context: InputContext, handler: InputScopeHandler, priority = 0): () => void {
    this.scopes = this.scopes.filter((s) => s.id !== id);
    this.scopes.push({ id, context, priority, handler });
    this.scopes.sort((a, b) => b.priority - a.priority);
    return () => {
      this.scopes = this.scopes.filter((s) => s.id !== id);
    };
  }

  public isCommandHeld(command: InputCommand): boolean {
    return this.heldCommands.has(command);
  }

  public getHeldMovement(): HeldMovementState {
    return {
      forward: this.heldCommands.has('move-forward'),
      backward: this.heldCommands.has('move-backward'),
      left: this.heldCommands.has('move-left'),
      right: this.heldCommands.has('move-right'),
    };
  }

  public getHeldCameraRotation(): HeldCameraRotationState {
    return {
      rotateLeft: this.heldCommands.has('camera-rotate-left'),
      rotateRight: this.heldCommands.has('camera-rotate-right'),
    };
  }

  public clearHeldKeys(): void {
    this.heldCommands.clear();
    this.heldKeysByCommand.clear();
  }

  public handleBlur(): void {
    this.clearHeldKeys();
  }

  public handleVisibilityChange(hidden: boolean): void {
    if (hidden) {
      this.clearHeldKeys();
    }
  }

  /**
   * Processes a keydown event and returns true if a command or scope consumed it.
   */
  public handleKeyDown(event: KeyboardEventLike): boolean {
    if (isImeComposingEvent(event)) {
      return false;
    }

    const normalizedKey = normalizeKey(event.key);
    if (!normalizedKey) {
      return false;
    }

    // Never intercept browser/OS shortcuts like Ctrl+C, Cmd+R, Alt+ArrowLeft
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }

    const activeContext = this.contextManager.getActiveContext(event.target);

    if (activeContext === 'welcome') {
      return false;
    }

    // Escape always takes global priority (unless IME composing, checked above)
    if (normalizedKey === 'escape') {
      if (event.repeat) return true;
      this.clearHeldKeys();
      const handled = this.dispatchCommand('escape', event);
      if (handled) {
        event.preventDefault?.();
      }
      return handled;
    }

    // Scoped handlers for the active context (e.g. minigame Snake/Tetris)
    for (const scope of this.scopes) {
      if (scope.context !== activeContext) continue;
      const consumed = scope.handler(event, normalizedKey, 'keydown');
      if (consumed === true) {
        return true;
      }
    }

    // Never leak world bindings into non-world contexts
    if (activeContext !== 'world') {
      this.clearHeldKeys();
      return false;
    }

    // Keep browser-generated clicks on focused native controls ahead of world shortcuts.
    if (isNativeActivationKey(normalizedKey, event.target)) return false;

    const matchedBinding = this.findMatchingBinding(event, normalizedKey, activeContext);
    if (!matchedBinding) {
      return false;
    }

    if (matchedBinding.holdable) {
      let keySet = this.heldKeysByCommand.get(matchedBinding.command);
      if (!keySet) {
        keySet = new Set<string>();
        this.heldKeysByCommand.set(matchedBinding.command, keySet);
      }
      const isFreshPress = !this.heldCommands.has(matchedBinding.command);
      keySet.add(normalizedKey);
      this.heldCommands.add(matchedBinding.command);

      if (matchedBinding.preventDefault) {
        event.preventDefault?.();
      }
      if (isFreshPress || matchedBinding.allowRepeat) {
        this.dispatchCommand(matchedBinding.command, event);
      }
      return true;
    }

    // One-shot command: suppress browser auto-repeat unless explicitly allowed
    if (event.repeat && !matchedBinding.allowRepeat) {
      if (matchedBinding.preventDefault) {
        event.preventDefault?.();
      }
      return true;
    }

    if (matchedBinding.preventDefault) {
      event.preventDefault?.();
    }
    return this.dispatchCommand(matchedBinding.command, event);
  }

  public handleKeyUp(event: KeyboardEventLike): void {
    const normalizedKey = normalizeKey(event.key);
    if (!normalizedKey) return;

    const activeContext = this.contextManager.getActiveContext(event.target);
    for (const scope of this.scopes) {
      if (scope.context !== activeContext) continue;
      scope.handler(event, normalizedKey, 'keyup');
    }

    for (const binding of this.bindings) {
      if (!binding.holdable) continue;
      if (!binding.keys.includes(normalizedKey)) continue;
      const keySet = this.heldKeysByCommand.get(binding.command);
      if (keySet) {
        keySet.delete(normalizedKey);
        if (keySet.size === 0) {
          this.heldKeysByCommand.delete(binding.command);
          this.heldCommands.delete(binding.command);
        }
      } else {
        this.heldCommands.delete(binding.command);
      }
    }
  }

  private findMatchingBinding(
    event: KeyboardEventLike,
    normalizedKey: string,
    activeContext: InputContext,
  ): KeyBindingDefinition | null {
    for (const binding of this.bindings) {
      if (!binding.contexts.includes(activeContext)) continue;

      // '?' can arrive as key==='?' (with shiftKey===true) or shiftKey && key==='/'
      const matchesQuestionMark =
        binding.command === 'open-controls-help' &&
        (normalizedKey === '?' || (event.shiftKey === true && normalizedKey === '/'));

      const matchesKey =
        matchesQuestionMark ||
        binding.keys.includes(normalizedKey) ||
        (event.code !== undefined && binding.codes?.includes(event.code) === true);

      if (!matchesKey) continue;

      if (event.shiftKey && !binding.allowShift && !matchesQuestionMark) {
        continue;
      }

      return binding;
    }
    return null;
  }

  private dispatchCommand(command: InputCommand, event: KeyboardEventLike): boolean {
    const handlers = this.commandHandlers.get(command);
    if (!handlers || handlers.size === 0) return false;
    let anyHandled = false;
    for (const handler of handlers) {
      const result = handler(event);
      if (result !== false) {
        anyHandled = true;
      }
    }
    return anyHandled;
  }
}

export const inputManager = new InputManager();
