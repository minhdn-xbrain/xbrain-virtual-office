import { useOfficeOverlayStore } from './useOfficeOverlayStore';
import { useMinigamesStore } from '../../modules/activities/minigames';
import { useCommerceStore } from '../../modules/commerce';
import { useIdentityStore, getPermissionDeniedReason, hasPermission } from '../../modules/identity';
import { useInventoryStore } from '../../modules/inventory';
import { useSocialStore } from '../../modules/social';
import { useNotificationStore } from '../hud/useNotificationStore';
import { useHotbarStore } from '../hud/useHotbarStore';
import { resolveSlotItemId, type HotbarSlotIndex } from '../hud/hotbarLogic';
import { useEffect } from 'react';
import { audioManager } from '../../world/engine/audioManager';

import { isEditableEventTarget } from '../../world/engine/input/InputContextManager';
import { inputManager } from '../../world/engine/input/InputManager';
import { useSelectedWorldItem } from '../../world/engine/interaction/officeInteractionRuntime';
import { movementCoordinator } from '../../world/engine/movement/MovementCoordinator';
import { clearAutoApproachRuntime } from '../../world/engine/playerRuntime';
import { getObjectDefinitionByItemId } from '../../../shared/world/objects';
import { useBuildModeStore } from '../../world/store/useBuildModeStore';
import { useWorldStore } from '../../world/store/useWorldStore';
import type { ActiveModalType } from '../../kernel/types/world';
import { overlayManager, useOverlayUiStore } from './OverlayManager';
import type { OverlayId } from './overlayTypes';

const MODAL_TO_OVERLAY_ID: Record<Exclude<ActiveModalType, null>, OverlayId> = {
  announcements: 'modal:announcements',
  meetingNotes: 'modal:meetingNotes',
  gomoku: 'modal:gomoku',
  shop: 'modal:shop',
  gameCenter: 'modal:gameCenter',
  deskEditor: 'modal:deskEditor',
  deskShowcase: 'modal:deskShowcase',
  livingOffice: 'modal:livingOffice',
  adminConsole: 'modal:adminConsole',
};

const HOTBAR_COMMANDS: ReadonlyArray<{
  command: 'hotbar-1' | 'hotbar-2' | 'hotbar-3' | 'hotbar-4';
  slot: HotbarSlotIndex;
}> = [
  { command: 'hotbar-1', slot: 0 },
  { command: 'hotbar-2', slot: 1 },
  { command: 'hotbar-3', slot: 2 },
  { command: 'hotbar-4', slot: 3 },
];

/**
 * Synchronizes useWorldStore + useOverlayUiStore + active minigame state
 * into the centralized OverlayManager and InputContextManager.
 */
export function syncInputAndOverlayContext(): void {
  const game = useWorldStore.getState();
  const ui = useOverlayUiStore.getState();
  const { activeGameTab } = useMinigamesStore.getState();

  const activeMinigame =
    (useOfficeOverlayStore.getState().activeModal === 'gameCenter' &&
      (activeGameTab === 'snake' || activeGameTab === 'tetris')) ||
    false;

  const hasEditableFocus = typeof document !== 'undefined' && isEditableEventTarget(document.activeElement);

  const hasActiveModal =
    useOfficeOverlayStore.getState().activeModal !== null || ui.controlsHelpOpen || overlayManager.hasActiveModal();

  const hasActivePopover =
    useOfficeOverlayStore.getState().profilePopoverOpen ||
    useOfficeOverlayStore.getState().zoneDropdownOpen ||
    useOfficeOverlayStore.getState().selectedCharacterId !== null ||
    useSelectedWorldItem.getState().id !== null ||
    ui.settingsPopoverOpen ||
    ui.emotePickerOpen ||
    ui.officeMenuOpen ||
    overlayManager.hasActivePopover();

  inputManager.updateContext({
    screen: game.screen,
    hasActiveMinigame: activeMinigame,
    hasActiveModal,
    chatOpen: useSocialStore.getState().chatOpen,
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
  const screen = useWorldStore((s) => s.screen);
  const activeModal = useOfficeOverlayStore((s) => s.activeModal);
  const chatOpen = useSocialStore((s) => s.chatOpen);
  const profilePopoverOpen = useOfficeOverlayStore((s) => s.profilePopoverOpen);
  const zoneDropdownOpen = useOfficeOverlayStore((s) => s.zoneDropdownOpen);
  const selectedCharacterId = useOfficeOverlayStore((s) => s.selectedCharacterId);
  const selectedWorldItemId = useSelectedWorldItem((s) => s.id);
  const buildModeActive = useBuildModeStore((s) => s.active);
  const activeGameTab = useMinigamesStore((s) => s.activeGameTab);

  const settingsPopoverOpen = useOverlayUiStore((s) => s.settingsPopoverOpen);
  const emotePickerOpen = useOverlayUiStore((s) => s.emotePickerOpen);
  const officeMenuOpen = useOverlayUiStore((s) => s.officeMenuOpen);
  const controlsHelpOpen = useOverlayUiStore((s) => s.controlsHelpOpen);

  // Close transient popovers cleanly whenever Build Mode becomes active so menus never overlap the build bar.
  useEffect(() => {
    if (!buildModeActive) return;
    useOverlayUiStore.getState().closeAllUiPopovers();
    const overlayState = useOfficeOverlayStore.getState();
    if (overlayState.profilePopoverOpen) overlayState.setProfilePopoverOpen(false);
    if (overlayState.zoneDropdownOpen) overlayState.setZoneDropdownOpen(false);
    if (overlayState.selectedCharacterId) overlayState.selectCharacter(null);
    if (useSelectedWorldItem.getState().id !== null) useSelectedWorldItem.setState({ id: null });
  }, [buildModeActive]);

  // 1. Sync store-driven overlay flags into OverlayManager stack
  useEffect(() => {
    if (screen !== 'playing') {
      useBuildModeStore.getState().exitBuildMode();
      useSelectedWorldItem.setState({ id: null });
      overlayManager.clearAll({ silent: true });
      useOverlayUiStore.getState().closeAllUiPopovers();
      useHotbarStore.getState().clearSlot();
      syncInputAndOverlayContext();
      return;
    }

    // Active Modal
    for (const [modalKey, overlayId] of Object.entries(MODAL_TO_OVERLAY_ID)) {
      if (activeModal === modalKey) {
        if (!overlayManager.isOpen(overlayId)) {
          overlayManager.open({
            id: overlayId,
            previousFocus: useOfficeOverlayStore.getState().modalOpener,
            kind: 'modal',
            dismissPolicy: 'escape-and-backdrop',
            onClose: () => {
              if (useOfficeOverlayStore.getState().activeModal === modalKey) {
                useOfficeOverlayStore.getState().closeActiveModal();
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
          previousFocus: null, // ControlsHelp restores its opener after the native dialog closes.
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
            if (useOfficeOverlayStore.getState().profilePopoverOpen) {
              useOfficeOverlayStore.getState().setProfilePopoverOpen(false);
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
          previousFocus: document.querySelector<HTMLElement>('[data-overlay-trigger="dropdown:zone"]'),
          kind: 'dropdown',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useOfficeOverlayStore.getState().zoneDropdownOpen) {
              useOfficeOverlayStore.getState().setZoneDropdownOpen(false);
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
          previousFocus: document.querySelector<HTMLElement>(
            `[data-character-trigger="${CSS.escape(selectedCharacterId)}"]`,
          ),
          kind: 'character-card',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useOfficeOverlayStore.getState().selectedCharacterId !== null) {
              useOfficeOverlayStore.getState().selectCharacter(null);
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

    // Bottom Dock "Văn phòng" Menu Popover
    if (officeMenuOpen) {
      if (!overlayManager.isOpen('popover:officeMenu')) {
        overlayManager.open({
          id: 'popover:officeMenu',
          previousFocus: useOverlayUiStore.getState().officeMenuOpener,
          kind: 'popover',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useOverlayUiStore.getState().officeMenuOpen) {
              useOverlayUiStore.getState().setOfficeMenuOpen(false);
            }
          },
        });
      }
    } else if (overlayManager.isOpen('popover:officeMenu')) {
      overlayManager.close('popover:officeMenu', { silent: true, restoreFocus: false });
    }

    // World Item Action Menu Popover
    if (selectedWorldItemId) {
      if (!overlayManager.isOpen('popover:itemAction')) {
        overlayManager.open({
          id: 'popover:itemAction',
          kind: 'popover',
          dismissPolicy: 'escape-and-outside-click',
          onClose: () => {
            if (useSelectedWorldItem.getState().id !== null) {
              useSelectedWorldItem.setState({ id: null });
            }
          },
        });
      }
    } else if (overlayManager.isOpen('popover:itemAction')) {
      overlayManager.close('popover:itemAction', { silent: true, restoreFocus: false });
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
            if (useSocialStore.getState().chatOpen) {
              useSocialStore.getState().setChatOpen(false);
            }
            if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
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
    selectedWorldItemId,
    settingsPopoverOpen,
    emotePickerOpen,
    officeMenuOpen,
    controlsHelpOpen,
    activeGameTab,
  ]);

  // Register keyboard command handlers and global DOM event listeners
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
        const build = useBuildModeStore.getState();
        if (build.active) {
          if (build.tool === 'move') build.cancelMove();
          else if (build.selectedObjectId) build.selectPlacedObject(null);
          else build.exitBuildMode();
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
        useWorldStore.getState().cycleCameraMode();
        return true;
      }),
    );

    // E triggers unified contextual interaction
    unsubs.push(
      inputManager.onCommand('interact-context', () => {
        useWorldStore.getState().executeContextualInteraction();
        return true;
      }),
    );

    // Enter opens chat from World
    unsubs.push(
      inputManager.onCommand('open-chat', () => {
        inputManager.clearHeldKeys();
        useBuildModeStore.getState().exitBuildMode();
        useSocialStore.getState().setChatOpen(true);
        return true;
      }),
    );

    // I opens Inventory for employees; Guests receive a polite capability notice.
    unsubs.push(
      inputManager.onCommand('open-inventory', () => {
        inputManager.clearHeldKeys();
        const user = useIdentityStore.getState().sessionUser;
        if (!hasPermission(user, 'inventory.manage')) {
          useNotificationStore.getState().pushToast(getPermissionDeniedReason('inventory.manage'), 'info');
          return true;
        }
        useCommerceStore.getState().setActiveShopTab('inventory');
        useOfficeOverlayStore.getState().setActiveModal('shop');
        return true;
      }),
    );

    // B toggles Build Mode for employees
    unsubs.push(
      inputManager.onCommand('toggle-build-mode', () => {
        const build = useBuildModeStore.getState();
        if (build.active) {
          build.exitBuildMode();
          return true;
        }
        const inv = useInventoryStore.getState();
        const preferred =
          inv.selectedItemId && getObjectDefinitionByItemId(inv.selectedItemId, inv.catalogRevisions)
            ? inv.selectedItemId
            : (inv.inventory.find(
                (entry) =>
                  entry.quantity > 0 && Boolean(getObjectDefinitionByItemId(entry.itemId, inv.catalogRevisions)),
              )?.itemId ?? null);
        build.enterBuildMode(preferred);
        return true;
      }),
    );

    // R and T rotate placement preview or selected object while Build Mode is active
    unsubs.push(
      inputManager.onCommand('build-rotate', () => {
        const build = useBuildModeStore.getState();
        if (!build.active) return false;
        build.rotatePreview(1);
        return true;
      }),
    );
    unsubs.push(
      inputManager.onCommand('camera-rotate-right', () => {
        const build = useBuildModeStore.getState();
        if (!build.active) return false;
        build.rotatePreview(1);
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

    // Number-key hotbar slot selection (1-4); pressing active slot again stows/unequips
    for (const { command, slot } of HOTBAR_COMMANDS) {
      unsubs.push(
        inputManager.onCommand(command, () => {
          const nextSlot = useHotbarStore.getState().toggleSlot(slot);
          const { quickbarItemIds } = useInventoryStore.getState();
          useInventoryStore.setState({
            selectedItemId: resolveSlotItemId(quickbarItemIds, nextSlot),
          });
          return true;
        }),
      );
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      syncInputAndOverlayContext();
      if (useWorldStore.getState().screen === 'playing') {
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
      if (useWorldStore.getState().screen === 'playing') {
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
