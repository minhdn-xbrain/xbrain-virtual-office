export type InputContext =
  | 'welcome'
  | 'world'
  | 'popover'
  | 'chat'
  | 'text-input'
  | 'modal'
  | 'minigame';

export type InputCommand =
  | 'move-forward'
  | 'move-backward'
  | 'move-left'
  | 'move-right'
  | 'camera-rotate-left'
  | 'camera-rotate-right'
  | 'camera-cycle'
  | 'interact-context'
  | 'emote-1'
  | 'emote-2'
  | 'emote-3'
  | 'emote-4'
  | 'open-chat'
  | 'open-inventory'
  | 'open-controls-help'
  | 'escape';

export type InputCategory =
  | 'movement'
  | 'interaction'
  | 'camera'
  | 'social'
  | 'interface';

export interface KeyBindingDefinition {
  id: string;
  command: InputCommand;
  /** Normalized lowercase keys (e.g., 'w', 'arrowup', '?', 'escape') */
  keys: readonly string[];
  /** Optional physical KeyboardEvent.code fallbacks (for non-Latin layouts or shifted keys) */
  codes?: readonly string[];
  displayKeyVi: string;
  labelVi: string;
  descriptionVi: string;
  category: InputCategory;
  contexts: readonly InputContext[];
  holdable: boolean;
  preventDefault: boolean;
  allowRepeat?: boolean;
  /** Allow Shift modifier (e.g. '?' requires Shift + '/') */
  allowShift?: boolean;
  /** Marks backward-compatible aliases (e.g. 1-4 emotes) */
  legacy?: boolean;
}

export interface MouseControlDocumentation {
  id: string;
  inputVi: string;
  labelVi: string;
  descriptionVi: string;
  category: InputCategory;
}

export interface KeyboardEventLike {
  key?: unknown;
  code?: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
  target?: unknown;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

export interface InputContextSnapshot {
  screen: 'title' | 'playing';
  hasActiveMinigame: boolean;
  hasActiveModal: boolean;
  chatOpen: boolean;
  hasEditableFocus: boolean;
  hasActivePopover: boolean;
}

export type InputCommandHandler = (event: KeyboardEventLike) => boolean | void;

export type InputScopeHandler = (
  event: KeyboardEventLike,
  normalizedKey: string,
  eventType: 'keydown' | 'keyup',
) => boolean | void;

export interface RegisteredInputScope {
  id: string;
  context: InputContext;
  priority: number;
  handler: InputScopeHandler;
}
