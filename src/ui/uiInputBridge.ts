import { useEffect } from 'react';
import { audioManager } from '../engine/audioManager';
import { getPermissionDeniedReason, hasPermission } from '../engine/auth/permissionPolicy';
import { isEditableEventTarget } from '../engine/input/InputContextManager';
import { inputManager } from '../engine/input/InputManager';
import { movementCoordinator } from '../engine/movement/MovementCoordinator';
import { clearAutoApproachRuntime } from '../engine/playerRuntime';
import { useEconomyStore } from '../store/useEconomyStore';
import { useGameStore } from '../store/useGameStore';
import type { ActiveModalType, EmoteType } from '../types/game';
import { overlayManager, useOverlayUiStore } from './OverlayManager';
import type { OverlayId } from './overlayTypes';

const MODAL_TO_OVERLAY_ID: Record<Exclude<ActiveModalType, null>, OverlayId> = {
  announcements: 'modal:announcements',
  meetingNotes: 'modal:meetingNotes',
  gomoku: 'modal:gomoku',
  shop: 'modal:shop',
  gameCenter: 'modal:gameCenter',
  deskEditor: 'modal:deskEditor',
  livingOffice: 'modal:livingOffice',
  adminConsole: 'modal:adminConsole',
};

const EMOTE_COMMANDS: ReadonlyArray<{ command: 'emote-1' | 'emote-2' | 'emote-3' | 'emote-4'; emote: EmoteType }> = [
  { command: 'emote-1', emote: 'wave' },
  { command: 'emote-2', emote: 'happy' },
  { command: 'emote-3', emote: 'clap' },
  { command: 'emote-4', emote: 'thumbsup' },
];

/**
 * Synchronizes useGameStore + useOverlayUiStore + active minigame state
 * into the centralized OverlayManager and InputContextManager.
 */
export function syncInputAndOverlayContext(): void {
  const game = useGameStore.getState();
  const ui = useOverlayUiStore.getState();
  const eco = useEconomyStore.getState();

  const activeMinigame =
    (game.activeModal === 'gameCenter' &&
      (eco.activeGameTab === 'snake' || eco.activeGameTab === 'tetris')) ||
    false;

  const hasEditableFocus =
    typeof document !== 'undefined' && isEditableEventTarget(document.activeElement);

  const hasActiveModal =
    game.activeModal !== null || ui.controlsHelpOpen || overlayManager.hasActiveModal();

  const hasActivePopover =
    game.profilePopoverOpen ||
    game.zoneDropdownOpen ||
    game.selectedCharacterId !== null ||
    ui.settingsPopoverOpen ||
    ui.emotePickerOpen ||
    overlayManager.hasActivePopover();

  inputManager.updateContext({
    screen: game.screen,
    hasActiveMinigame: activeMinigame,
    hasActiveModal,
    chatOpen: game.chatOpen,
    hasEditableFocus,
    hasActivePopover,
  });
}

/**
 * Helper to collect all overlay IDs containing a clicked DOM node
 * via `data-overlay-id` or `data-overlay-trigger` attributes.
 */
function collectClickedOverlayIds(target: EventTarget | null): Set<string> {
  const ids = new Set<string>();
  if (!(target instanceof Element)) return ids;
  let el: Element | null = target;
  while (el) {
    const oid = el.getAttribute('data-overlay-id');
    if (oid) ids.add(oid);
    const trig = el.getAttribute('data-overlay-trigger');
    if (trig) ids.add(trig);
    el = el.parentElement;
  }
  return ids;
}

/**
 * Single application-wide DOM input & overlay bridge.
 * Mounted once at the top level (App.tsx) — eliminates duplicate window keyboard/outside-click listeners.
 */
export function UiInputBridge() {
  const screen = useGameStore((s) => s.screen);
  const activeModal = useGameStore((s) => s.activeModal);
  const chatOpen = useGameStore((s) => s.chatOpen);
  const profilePopoverOpen = useGameStore((s) => s.profilePopoverOpen);
  const zoneDropdownOpen = useGameStore((s) => s.zoneDropdownOpen);
  const selectedCharacterId = useGameStore((s) => s.selectedCharacterId);
  const activeGameTab = useEconomyStore((s) => s.activeGameTab);

  const settingsPopoverOpen = useOverlayUiStore((s) => s.settingsPopoverOpen);
  const emotePickerOpen = useOverlayUiStore((s) => s.emotePickerOpen);
  const controlsHelpOpen = useOverlayUiStore((s) => s.controlsHelpOpen);

  // 1. Sync store-driven overlay flags into OverlayManager stack
  useEffect(() => {
    if (screen !== 'playing') {
      overlayManager.clearAll({ silent: true });
      useOverlayUiStore.getState().closeAllUiPopovers();
      syncInputAndOverlayContext();
      return;
    }

    // Active Modal
    for (const [modalKey, overlayId] of Object.entries(MODAL_TO_OVERLAY_ID)) {
      if (activeModal === modalKey) {
        if (!overlayManager.isOpen(overlayId)) {
          overlayManager.open({
            id: overlayId,
            kind: 'modal',
            dismissPolicy: 'escape-and-backdrop',
            onClose: () => {
              if (useGameStore.getState().activeModal === modalKey) {
                useGameStore.getState().closeActiveModal();
              }
            },
          });
        }
      } else if (overlayManager.isOpen(overlayId)) {
        overlayManager.close(overlayId, { silent: true, restoreFocus: false });
      }
    }

    // Controls Help Modal
    if (controlsHelpOpen) {
      if (!overlayManager.isOpen('modal:controlsHelp')) {
        overlayManager.open({
          id: 'modal:controlsHelp',
          kind: 'modal',
          dismissPolicy: 'escape-and-backdrop',
          onClose: () => {
            if (useOverlayUiStore.getState().controlsHelpOpen) {
              useOverlayUiStore.getState().setControlsHelpOpen(false);
            }
          },
        });
      }
    } else if (overlayManager.isOpen('modal:controlsHelp')) {
      overlayManager.close('modal:controlsHelp', { silent: true, restoreFocus: false });
    }

    // Profile Popover
    if (profilePopoverOpen) {
      if (!overlayManager.isOpen('popover:profile')) {
        overlayManager.open({
          id: 'popover:profile',
          kind: 'popover',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useGameStore.getState().profilePopoverOpen) {
              useGameStore.getState().setProfilePopoverOpen(false);
            }
          },
        });
      }
    } else if (overlayManager.isOpen('popover:profile')) {
      overlayManager.close('popover:profile', { silent: true, restoreFocus: false });
    }

    // Zone Dropdown
    if (zoneDropdownOpen) {
      if (!overlayManager.isOpen('dropdown:zone')) {
        overlayManager.open({
          id: 'dropdown:zone',
          kind: 'dropdown',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useGameStore.getState().zoneDropdownOpen) {
              useGameStore.getState().setZoneDropdownOpen(false);
            }
          },
        });
      }
    } else if (overlayManager.isOpen('dropdown:zone')) {
      overlayManager.close('dropdown:zone', { silent: true, restoreFocus: false });
    }

    // Character Profile Card (now unified with outside-click + Escape!)
    if (selectedCharacterId) {
      if (!overlayManager.isOpen('card:character')) {
        overlayManager.open({
          id: 'card:character',
          kind: 'character-card',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useGameStore.getState().selectedCharacterId !== null) {
              useGameStore.getState().selectCharacter(null);
            }
          },
        });
      }
    } else if (overlayManager.isOpen('card:character')) {
      overlayManager.close('card:character', { silent: true, restoreFocus: false });
    }

    // Settings Popover
    if (settingsPopoverOpen) {
      if (!overlayManager.isOpen('popover:settings')) {
        overlayManager.open({
          id: 'popover:settings',
          kind: 'popover',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useOverlayUiStore.getState().settingsPopoverOpen) {
              useOverlayUiStore.getState().setSettingsPopoverOpen(false);
            }
          },
        });
      }
    } else if (overlayManager.isOpen('popover:settings')) {
      overlayManager.close('popover:settings', { silent: true, restoreFocus: false });
    }

    // Emote Picker Popover
    if (emotePickerOpen) {
      if (!overlayManager.isOpen('popover:emote')) {
        overlayManager.open({
          id: 'popover:emote',
          kind: 'popover',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useOverlayUiStore.getState().emotePickerOpen) {
              useOverlayUiStore.getState().setEmotePickerOpen(false);
            }
          },
        });
      }
    } else if (overlayManager.isOpen('popover:emote')) {
      overlayManager.close('popover:emote', { silent: true, restoreFocus: false });
    }

    // Chat layer (pushed on top when opened so Escape closes Chat FIRST)
    if (chatOpen) {
      if (!overlayManager.isOpen('chat')) {
        overlayManager.open({
          id: 'chat',
          kind: 'chat',
          dismissPolicy: 'escape',
          blocksWorldInput: true,
          onClose: () => {
            if (useGameStore.getState().chatOpen) {
              useGameStore.getState().setChatOpen(false);
            }
            if (
              typeof document !== 'undefined' &&
              document.activeElement instanceof HTMLElement
            ) {
              document.activeElement.blur();
            }
          },
        });
      }
    } else if (overlayManager.isOpen('chat')) {
      overlayManager.close('chat', { silent: true, restoreFocus: false });
    }

    syncInputAndOverlayContext();
  }, [
    screen,
    activeModal,
    chatOpen,
    profilePopoverOpen,
    zoneDropdownOpen,
    selectedCharacterId,
    settingsPopoverOpen,
    emotePickerOpen,
    controlsHelpOpen,
    activeGameTab,
  ]);

  // 2. Register core V1 keyboard command handlers & single global DOM event listeners
  useEffect(() => {
    const unsubs: Array<() => void> = [];

    // Escape: strictly closes ONLY the topmost overlay layer per keypress
    unsubs.push(
      inputManager.onCommand('escape', () => {
        const closed = overlayManager.closeTopmostByEscape();
        if (closed) {
          syncInputAndOverlayContext();
          return true;
        }
        // Fallback: if an editable element is focused outside tracked overlays, blur it
        if (
          typeof document !== 'undefined' &&
          document.activeElement instanceof HTMLElement &&
          isEditableEventTarget(document.activeElement)
        ) {
          document.activeElement.blur();
          syncInputAndOverlayContext();
          return true;
        }
        return false;
      }),
    );

    // Movement keys immediately cancel auto-approach / click-to-walk & pending approach interaction
    const cancelApproachOnMove = () => {
      clearAutoApproachRuntime();
      movementCoordinator.cancel('manual-input');
      return true;
    };
    unsubs.push(inputManager.onCommand('move-forward', cancelApproachOnMove));
    unsubs.push(inputManager.onCommand('move-backward', cancelApproachOnMove));
    unsubs.push(inputManager.onCommand('move-left', cancelApproachOnMove));
    unsubs.push(inputManager.onCommand('move-right', cancelApproachOnMove));

    // V cycles camera mode
    unsubs.push(
      inputManager.onCommand('camera-cycle', () => {
        useGameStore.getState().cycleCameraMode();
        return true;
      }),
    );

    // E triggers unified contextual interaction
    unsubs.push(
      inputManager.onCommand('interact-context', () => {
        useGameStore.getState().executeContextualInteraction();
        return true;
      }),
    );

    // Enter opens chat from World
    unsubs.push(
      inputManager.onCommand('open-chat', () => {
        inputManager.clearHeldKeys();
        useGameStore.getState().setChatOpen(true);
        return true;
      }),
    );

    // I opens Inventory for employees; Guests receive a polite capability notice.
    unsubs.push(
      inputManager.onCommand('open-inventory', () => {
        inputManager.clearHeldKeys();
        const user = useGameStore.getState().sessionUser;
        if (!hasPermission(user, 'inventory.manage')) {
          useEconomyStore.getState().pushToast(getPermissionDeniedReason('inventory.manage'), 'info');
          return true;
        }
        useEconomyStore.getState().setActiveShopTab('inventory');
        useGameStore.getState().setActiveModal('shop');
        return true;
      }),
    );

    // ? opens Controls Help modal
    unsubs.push(
      inputManager.onCommand('open-controls-help', () => {
        inputManager.clearHeldKeys();
        useOverlayUiStore.getState().setControlsHelpOpen(true);
        return true;
      }),
    );

    // 1-4 legacy emote shortcuts
    for (const { command, emote } of EMOTE_COMMANDS) {
      unsubs.push(
        inputManager.onCommand(command, () => {
          useGameStore.getState().triggerEmote(emote);
          return true;
        }),
      );
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      syncInputAndOverlayContext();
      if (useGameStore.getState().screen === 'playing') {
        audioManager.unlockFromUserGesture();
      }
      inputManager.handleKeyDown(e);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      inputManager.handleKeyUp(e);
    };

    const handleBlur = () => {
      inputManager.handleBlur();
    };

    const handleVisibilityChange = () => {
      inputManager.handleVisibilityChange(document.hidden);
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (useGameStore.getState().screen === 'playing') {
        audioManager.unlockFromUserGesture();
      }
      const insideIds = collectClickedOverlayIds(e.target);
      const closed = overlayManager.handleOutsideClick(insideIds);
      if (closed) {
        syncInputAndOverlayContext();
      }
    };

    const handleFocusChange = () => {
      syncInputAndOverlayContext();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('focusin', handleFocusChange);
    window.addEventListener('focusout', handleFocusChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const unsubOverlay = overlayManager.subscribe(() => {
      syncInputAndOverlayContext();
    });

    return () => {
      unsubOverlay();
      for (const unsub of unsubs) unsub();
      inputManager.clearHeldKeys();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('focusin', handleFocusChange);
      window.removeEventListener('focusout', handleFocusChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  return null;
}
