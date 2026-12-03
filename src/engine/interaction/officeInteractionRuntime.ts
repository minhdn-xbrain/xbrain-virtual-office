import { ARCADE_STATIONS } from '../../config/arcadeStations';
import { OFFICE_MAP_DATA } from '../../map/officeMapData';
import { useEconomyStore } from '../../store/useEconomyStore';
import { networkAdapter, useGameStore } from '../../store/useGameStore';
import { useOverlayUiStore } from '../../ui/OverlayManager';
import { audioManager } from '../audioManager';
import { inputManager } from '../input/InputManager';
import { applySnapSlotPickup, applySnapSlotPlacement } from '../interaction';
import { movementCoordinator } from '../movement/MovementCoordinator';
import { playerRuntime } from '../playerRuntime';
import { registerDefaultActionHandlers } from './actionHandlers';
import { InteractionCoordinator } from './InteractionCoordinator';
import {
  buildOfficeInteractionTargets,
  worldInteractionRegistry,
} from './InteractionRegistry';
import {
  evaluateInteractionTarget,
  resolveWorldContextualInteraction,
} from './interactionResolver';
import type {
  InteractionExecutionOutcome,
  InteractionResolution,
  InteractionWorldSnapshot,
} from './interactionTypes';
import { useWorldHoverStore } from './worldHoverStore';

export const interactionCoordinator = new InteractionCoordinator(
  worldInteractionRegistry,
  movementCoordinator,
);

let initialized = false;
let lastDynamicSig = '';
let localPetPos: { id: string; nameVi: string; x: number; y: number; z: number } | null = null;

export function updateLocalPetTargetAnchor(
  pet: { id: string; nameVi: string; x: number; y: number; z: number } | null,
): void {
  localPetPos = pet;
  if (!pet) {
    // Remove any existing pet:* targets
    for (const t of worldInteractionRegistry.getTargetsByType('pet')) {
      worldInteractionRegistry.unregisterTarget(t.id);
    }
    return;
  }
  worldInteractionRegistry.upsertTarget({
    id: `pet:${pet.id}`,
    type: 'pet',
    labelVi: pet.nameVi,
    worldX: pet.x,
    worldY: pet.y + 0.35,
    worldZ: pet.z,
    interactRadius: 2.2,
    clickPolicy: 'approach-then-interact',
    metadata: { petId: pet.id },
  });
}

/**
 * Ensures static world targets and domain action handlers are registered once.
 */
export function ensureOfficeInteractionRuntimeInitialized(): void {
  if (initialized) return;
  initialized = true;

  const staticTargets = buildOfficeInteractionTargets({
    map: OFFICE_MAP_DATA,
    arcadeStations: ARCADE_STATIONS,
  });
  for (const t of staticTargets) {
    worldInteractionRegistry.upsertTarget(t);
  }

  registerDefaultActionHandlers(worldInteractionRegistry, {
    standFromChair: () => {
      const store = useGameStore.getState();
      if (!store.sittingChairId) return false;
      store.toggleSitChair();
      return true;
    },
    sitOnChair: (chairId) => {
      const store = useGameStore.getState();
      return store.sitOnChairById(chairId);
    },
    placeHeldItemInSlot: (slotId) => {
      const store = useGameStore.getState();
      if (!store.heldItem) return false;
      const result = applySnapSlotPlacement(
        slotId,
        store.heldItem,
        networkAdapter.localPlayerId,
        OFFICE_MAP_DATA.snapSlots,
        store.snapSlotStates,
      );
      if (!result.success) return false;
      audioManager.playItemPlace();
      networkAdapter.setHeldItem?.(result.nextHeldItem);
      useGameStore.setState({
        snapSlotStates: result.nextSlotStates,
        heldItem: result.nextHeldItem,
      });
      return true;
    },
    pickUpFromSlot: (slotId) => {
      const store = useGameStore.getState();
      const result = applySnapSlotPickup(slotId, store.heldItem, store.snapSlotStates);
      if (!result.success) return false;
      playerRuntime.pickupAnimStartedAt = Date.now();
      audioManager.playItemPickup();
      networkAdapter.setHeldItem?.(result.nextHeldItem);
      useGameStore.setState({
        snapSlotStates: result.nextSlotStates,
        heldItem: result.nextHeldItem,
      });
      return true;
    },
    useCoffeeMachine: () => {
      const store = useGameStore.getState();
      if (store.heldItem !== null) return false;
      playerRuntime.pickupAnimStartedAt = Date.now();
      audioManager.playItemPickup();
      networkAdapter.setHeldItem?.('coffee');
      useGameStore.setState({ heldItem: 'coffee' });
      void useEconomyStore.getState().recordActivityEvent('morning_start');
      return true;
    },
    toggleDeskLamp: (lampId) => {
      useGameStore.getState().toggleDeskLamp(lampId);
      void useEconomyStore.getState().recordActivityEvent('overtime');
    },
    openAnnouncements: () => {
      movementCoordinator.cancel('modal-open');
      useGameStore.getState().setActiveModal('announcements');
    },
    openMeetingProjector: () => {
      movementCoordinator.cancel('modal-open');
      useGameStore.getState().setActiveModal('meetingNotes');
    },
    openGomoku: () => {
      movementCoordinator.cancel('modal-open');
      useEconomyStore.getState().setActiveGameTab('gomoku');
      useGameStore.getState().setActiveModal('gameCenter');
    },
    openArcadeGame: (gameId) => {
      movementCoordinator.cancel('modal-open');
      useEconomyStore.getState().setActiveGameTab(gameId);
      useGameStore.getState().setActiveModal('gameCenter');
    },
    collectHiddenObject: (hiddenObjectId) => {
      void useEconomyStore.getState().collectHiddenObject(hiddenObjectId);
    },
    openDeskEditor: () => {
      movementCoordinator.cancel('modal-open');
      useGameStore.getState().setActiveModal('deskEditor');
    },
    inspectDesk: (deskId) => {
      const layout = useEconomyStore.getState().world.deskLayouts[deskId];
      const message = layout
        ? `Bàn ${deskId} thuộc sở hữu của ${layout.ownerName}.`
        : `Bàn ${deskId} hiện chưa có chủ.`;
      useEconomyStore.getState().pushToast(message, 'info');
    },
    selectCharacter: (npcId) => {
      useGameStore.getState().selectCharacter(npcId);
    },
    approachCharacter: (npcId) => {
      return useGameStore.getState().approachCharacter(npcId);
    },
    interactWithPet: (_petId, petNameVi) => {
      audioManager.playWave();
      useGameStore.getState().triggerEmote('happy');
      useEconomyStore
        .getState()
        .pushToast(`Bạn đã vuốt ve ${petNameVi}!`, 'success');
    },
  });
}

/**
 * Keeps dynamic targets (remaining daily hidden objects & NPC positions) synced in the registry.
 */
export function syncDynamicWorldTargets(): void {
  ensureOfficeInteractionRuntimeInitialized();

  const eco = useEconomyStore.getState();
  const game = useGameStore.getState();
  const hidden = eco.getRemainingDailyHiddenObjects();
  const remotes = game.remotePlayers;

  const sig = `${hidden.map((h) => h.id).join(',')}|${remotes.length}`;
  if (sig !== lastDynamicSig) {
    lastDynamicSig = sig;
    // Refresh hidden objects
    for (const prev of worldInteractionRegistry.getTargetsByType('hidden-object')) {
      worldInteractionRegistry.unregisterTarget(prev.id);
    }
    for (const obj of hidden) {
      worldInteractionRegistry.upsertTarget({
        id: obj.id,
        type: 'hidden-object',
        labelVi: obj.nameVi,
        worldX: obj.x,
        worldY: 0.35,
        worldZ: obj.z,
        interactRadius: 1.75,
        clickPolicy: 'approach-then-interact',
        zoneId: obj.zoneId,
        metadata: { rewardOc: obj.rewardOc },
      });
    }

    // Refresh NPCs
    const activeNpcIds = new Set(remotes.map((r) => `npc:${r.id}`));
    for (const prev of worldInteractionRegistry.getTargetsByType('npc')) {
      if (!activeNpcIds.has(prev.id)) {
        worldInteractionRegistry.unregisterTarget(prev.id);
      }
    }
  }

  for (let i = 0; i < remotes.length; i += 1) {
    const npc = remotes[i];
    worldInteractionRegistry.upsertTarget({
      id: `npc:${npc.id}`,
      type: 'npc',
      labelVi: npc.nickname,
      worldX: npc.x,
      worldY: npc.y + 1.0,
      worldZ: npc.z,
      interactRadius: 100,
      clickPolicy: 'select-only',
      zoneId: npc.zoneId ?? undefined,
      metadata: { npcId: npc.id },
    });
  }

  if (localPetPos) {
    updateLocalPetTargetAnchor(localPetPos);
  }
}

/**
 * Builds a fresh immutable snapshot of live world state for pure resolution & revalidation.
 */
export function createLiveInteractionSnapshot(
  occupiedChairSet?: ReadonlySet<string>,
): InteractionWorldSnapshot {
  const game = useGameStore.getState();
  const eco = useEconomyStore.getState();
  const ui = useOverlayUiStore.getState();

  const inputLocked =
    game.screen !== 'playing' ||
    game.activeModal !== null ||
    game.chatOpen ||
    ui.controlsHelpOpen ||
    !inputManager.contextManager.isWorldPointerAllowed();

  const occupied = occupiedChairSet ?? new Set(Object.keys(game.occupiedChairs));

  return {
    playerId: networkAdapter.localPlayerId,
    sessionUser: game.sessionUser,
    playerX: playerRuntime.x,
    playerZ: playerRuntime.z,
    sittingChairId: game.sittingChairId,
    heldItem: game.heldItem,
    inputLocked,
    lightingMode: game.lightingMode,
    occupiedChairIds: occupied,
    snapSlots: OFFICE_MAP_DATA.snapSlots,
    snapSlotStates: game.snapSlotStates,
    deskLampStates: game.deskLampStates,
    deskLayouts: eco.world.deskLayouts,
    claimedDeskId: eco.profile.claimedDeskId,
    collectedHiddenObjectIds: new Set(eco.profile.collectedHiddenIds),
  };
}

/**
 * Resolves the active proximity E-key / ContextActionPill interaction.
 */
export function resolveLiveContextualInteraction(
  occupiedChairSet?: ReadonlySet<string>,
): InteractionResolution | null {
  syncDynamicWorldTargets();
  const snap = createLiveInteractionSnapshot(occupiedChairSet);
  // Keyboard E-key also respects popover focus lock
  if (!inputManager.contextManager.isWorldKeyboardAllowed()) {
    return null;
  }
  return resolveWorldContextualInteraction(
    worldInteractionRegistry.getAllTargets(),
    snap,
  );
}

/**
 * Single semantic entry point shared identically by `E` key and `ContextActionPill` click.
 */
export function triggerUnifiedContextualInteraction(): InteractionExecutionOutcome {
  syncDynamicWorldTargets();
  audioManager.unlockFromUserGesture();
  const snap = createLiveInteractionSnapshot();
  if (!inputManager.contextManager.isWorldKeyboardAllowed()) {
    return { ok: false, phase: 'failed' };
  }
  return interactionCoordinator.triggerContextual(snap);
}

/**
 * Single semantic entry point for clicking any 3D world target.
 */
export function handleWorldTargetClick(targetId: string): InteractionExecutionOutcome {
  syncDynamicWorldTargets();
  audioManager.unlockFromUserGesture();
  const game = useGameStore.getState();
  if (game.screen !== 'playing' || !inputManager.contextManager.isWorldPointerAllowed()) {
    return { ok: false, phase: 'failed' };
  }

  const snap = createLiveInteractionSnapshot();
  const outcome = interactionCoordinator.interactWithTarget(
    targetId,
    snap,
    OFFICE_MAP_DATA,
    () => {
      if (useGameStore.getState().sittingChairId) {
        useGameStore.getState().toggleSitChair();
      }
    },
  );

  if (!outcome.ok && outcome.reasonVi && outcome.phase === 'failed') {
    useEconomyStore.getState().pushToast(outcome.reasonVi, 'warning');
  }

  return outcome;
}

/**
 * Click-to-Walk entry point for clicking walkable office floor.
 */
export function handleFloorWalkClick(worldX: number, worldZ: number): boolean {
  ensureOfficeInteractionRuntimeInitialized();
  audioManager.unlockFromUserGesture();
  const game = useGameStore.getState();
  if (game.screen !== 'playing' || !inputManager.contextManager.isWorldPointerAllowed()) {
    return false;
  }

  // Cancel any pending object interaction cleanly
  interactionCoordinator.cancel();

  // Stand up first if seated so Click-to-Walk always responds predictably
  if (game.sittingChairId) {
    game.toggleSitChair();
  }

  const res = movementCoordinator.walkToFloorPoint(
    playerRuntime.x,
    playerRuntime.z,
    worldX,
    worldZ,
    OFFICE_MAP_DATA,
  );

  if (res.ok) {
    playerRuntime.autoApproachActive = true;
    playerRuntime.autoApproachTargetId = null;
  }

  return res.ok;
}

/**
 * Evaluates a hovered 3D world target and updates the lightweight WorldHoverStore.
 */
export function handleWorldTargetHover(
  targetId: string,
  screenX: number,
  screenY: number,
): void {
  syncDynamicWorldTargets();
  const game = useGameStore.getState();
  if (game.screen !== 'playing' || !inputManager.contextManager.isWorldPointerAllowed()) {
    useWorldHoverStore.getState().clearHovered();
    return;
  }

  const target = worldInteractionRegistry.getTarget(targetId);
  if (!target) {
    useWorldHoverStore.getState().clearHovered();
    return;
  }

  const snap = createLiveInteractionSnapshot();
  const res = evaluateInteractionTarget(target, snap);
  if (!res) {
    useWorldHoverStore.getState().clearHovered();
    return;
  }

  useWorldHoverStore.getState().setHovered({
    targetId: res.targetId,
    targetType: res.targetType,
    labelVi: res.targetLabelVi,
    actionLabelVi: res.labelVi,
    available: res.available,
    unavailableReasonVi: res.unavailableReasonVi,
    worldX: res.worldX,
    worldY: res.worldY,
    worldZ: res.worldZ,
    screenX,
    screenY,
  });

  if (typeof document !== 'undefined') {
    document.body.style.cursor = res.available ? 'pointer' : 'not-allowed';
  }
}

export function clearWorldTargetHover(): void {
  useWorldHoverStore.getState().clearHovered();
  if (typeof document !== 'undefined') {
    document.body.style.cursor = 'auto';
  }
}
