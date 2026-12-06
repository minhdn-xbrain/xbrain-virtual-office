export type OverlayKind =
  | 'modal'
  | 'popover'
  | 'drawer'
  | 'dropdown'
  | 'character-card'
  | 'chat';

export type OverlayDismissPolicy =
  | 'escape'
  | 'outside-click'
  | 'backdrop-click'
  | 'escape-and-outside-click'
  | 'escape-and-backdrop'
  | 'explicit-only';

export type OverlayId =
  | 'modal:announcements'
  | 'modal:meetingNotes'
  | 'modal:gomoku'
  | 'modal:shop'
  | 'modal:gameCenter'
  | 'modal:deskEditor'
  | 'modal:deskShowcase'
  | 'modal:livingOffice'
  | 'modal:adminConsole'
  | 'modal:controlsHelp'
  | 'chat'
  | 'popover:profile'
  | 'popover:settings'
  | 'popover:emote'
  | 'popover:officeMenu'
  | 'dropdown:zone'
  | 'card:character'
  | (string & {});

export interface FocusableElementLike {
  focus?: () => void;
  blur?: () => void;
  isConnected?: boolean;
}

export interface OverlayDescriptor {
  id: OverlayId;
  kind: OverlayKind;
  dismissPolicy: OverlayDismissPolicy;
  blocksWorldInput?: boolean;
  previousFocus?: FocusableElementLike | null;
  onClose?: () => void;
}

export interface OverlaySnapshot {
  stack: readonly OverlayDescriptor[];
  topmostId: OverlayId | null;
  hasModal: boolean;
  hasChat: boolean;
  hasPopover: boolean;
  blocksWorldInput: boolean;
}
