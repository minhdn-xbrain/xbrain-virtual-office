import { formatOfficeClock } from '../officeClockDisplay';
import { create } from 'zustand';
import type { ItemBehaviorValue } from '../../../kernel/types/itemBehavior';
import { getPlacedItemTargets } from './placedItemTargets';
import { HIDDEN_INTERACTION_RADIUS } from '../../../../shared/office/commandEvidence';
import type { OfficePropAction } from '../../../../shared/multiplayer/types/world';
import { useOfficeOverlayStore } from '../../../ui/overlay/useOfficeOverlayStore';
import { openAnnouncementBoardOverlay } from '../../../ui/overlay/announcementFocus';
import { worldBindings, networkAdapter } from '../../store/worldBindings';
import { useWorldProjection } from '../../store/useWorldProjection';

import { ARCADE_STATIONS } from '../../config/arcadeStations';
import { OFFICE_MAP_DATA } from '../../map/officeMapData';
import { useWorldStore } from '../../store/useWorldStore';
import { useOverlayUiStore } from '../../../ui/overlay/OverlayManager';
import { audioManager } from '../audioManager';
import type { PetCommandAction, PetIntent } from '../petBehavior';
import { getActiveOfficeMap } from '../dynamicCollision';
import { inputManager } from '../input/InputManager';
import { applySnapSlotPickup, applySnapSlotPlacement } from '../interaction.ts';
import { movementCoordinator } from '../movement/MovementCoordinator';
import { clearAutoApproachRuntime, playerRuntime } from '../playerRuntime';
import { registerDefaultActionHandlers } from './actionHandlers';
import { InteractionCoordinator } from './InteractionCoordinator';
import { buildOfficeInteractionTargets, worldInteractionRegistry } from './InteractionRegistry';
import { evaluateInteractionTarget, resolveWorldContextualInteraction } from './interactionResolver';
import type {
  InteractionActionResult,
  InteractionExecutionOutcome,
  InteractionResolution,
  InteractionWorldSnapshot,
} from './interactionTypes';
import { useWorldHoverStore } from './worldHoverStore';

export const interactionCoordinator = new InteractionCoordinator(
  worldInteractionRegistry,
  movementCoordinator,
  (reason) => worldBindings.notify(reason, 'warning'),
);

let initialized = false;
let lastDynamicSig = '';
let registeredItems: ReturnType<typeof getPlacedItemTargets> | undefined;
export const useSelectedWorldItem = create<{ id: string | null }>(() => ({ id: null }));

interface LocalPetTarget {
  id: string;
  nameVi: string;
  x: number;
  y: number;
  z: number;
  react: () => InteractionActionResult;
  command?: (action: PetCommandAction) => InteractionActionResult;
  getIntent?: () => PetIntent;
}

let localPetPos: LocalPetTarget | null = null;
export const LOCAL_PET_INTERACT_RADIUS = 2.2;

export function getLocalPetTargetInfo(petId: string): { id: string; nameVi: string; intent: PetIntent } | null {
  if (!localPetPos || localPetPos.id !== petId) return null;
  return {
    id: localPetPos.id,
    nameVi: localPetPos.nameVi,
    intent: localPetPos.getIntent?.() ?? 'idle',
  };
}

export function executeLocalPetAction(petId: string, action: PetCommandAction): InteractionActionResult {
  if (localPetPos?.id !== petId || useWorldProjection.getState().equippedPet?.petId !== petId) {
    return { ok: false, reasonVi: 'Thú cưng này hiện không có mặt.' };
  }
  const result = localPetPos.command ? localPetPos.command(action) : localPetPos.react();
  if (!result.ok) return result;
  if (action === 'pet') {
    audioManager.playWave();
    worldBindings.triggerEmote('happy');
  } else if (action === 'play') {
    audioManager.playWave();
    worldBindings.triggerEmote('wave');
  } else if (action === 'follow') {
    audioManager.playItemPickup();
  }
  return { ok: true };
}

export function updateLocalPetTargetAnchor(pet: LocalPetTarget | null): void {
  localPetPos = pet;
  if (!pet) {
    // Remove any existing pet:* targets
    for (const t of worldInteractionRegistry.getTargetsByType('pet')) {
      worldInteractionRegistry.unregisterTarget(t.id);
    }
    if (useSelectedWorldItem.getState().id?.startsWith('pet:')) {
      useSelectedWorldItem.setState({ id: null });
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
    interactRadius: LOCAL_PET_INTERACT_RADIUS,
    clickPolicy: 'approach-then-interact',
    metadata: { petId: pet.id },
  });
}

const HIDDEN_PICKUP_MAX_WAIT_MS = 1_200;
const HIDDEN_PICKUP_POSE_POLL_MS = 40;

function waitForHiddenPickup(
  deadline: number,
  waitingForPose: () => boolean,
  isCurrent: () => boolean,
): Promise<boolean> {
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = (canSubmit: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(canSubmit);
    };
    const check = () => {
      if (done) return;
      if (!isCurrent()) return finish(false);
      const remaining = deadline - performance.now();
      // The Worker independently checks fresh stationarity and range, including on timeout.
      if (remaining <= 0 || !waitingForPose()) return finish(true);
      if (timer === undefined) {
        timer = setTimeout(
          () => {
            timer = undefined;
            check();
          },
          Math.min(HIDDEN_PICKUP_POSE_POLL_MS, remaining),
        );
      }
    };
    const unsubscribe = useWorldStore.subscribe((state, previous) => {
      // Leaving and quickly reopening the office must not revive an old pickup.
      if (state.screen !== 'playing') return finish(false);
      if (state.activityStatus === 'idle' && previous.activityStatus !== 'idle') {
        // Read pose after the frame and other synchronous store listeners have finished.
        queueMicrotask(check);
      }
    });
    check();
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
      const store = useWorldStore.getState();
      if (!store.sittingChairId) return false;
      store.toggleSitChair();
      return true;
    },
    sitOnChair: (chairId, id) => {
      if (networkAdapter.mode === 'multiplayer') return networkAdapter.confirmSitChair?.(chairId, id) ?? false;
      const store = useWorldStore.getState();
      return store.sitOnChairById(chairId);
    },
    placeHeldItemInSlot: (slotId, id) => {
      if (networkAdapter.mode === 'multiplayer') return submitOfficeProp({ type: 'place', slotId }, id);
      const store = useWorldStore.getState();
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
      useWorldStore.setState({
        snapSlotStates: result.nextSlotStates,
        heldItem: result.nextHeldItem,
      });
      return true;
    },
    pickUpFromSlot: (slotId, id) => {
      if (networkAdapter.mode === 'multiplayer') return submitOfficeProp({ type: 'take', slotId }, id);
      const store = useWorldStore.getState();
      const result = applySnapSlotPickup(slotId, store.heldItem, store.snapSlotStates);
      if (!result.success) return false;
      playerRuntime.pickupAnimStartedAt = Date.now();
      audioManager.playItemPickup();
      networkAdapter.setHeldItem?.(result.nextHeldItem);
      useWorldStore.setState({
        snapSlotStates: result.nextSlotStates,
        heldItem: result.nextHeldItem,
      });
      return true;
    },
    useCoffeeMachine: (id) => {
      if (networkAdapter.mode === 'multiplayer') return submitOfficeProp({ type: 'coffee' }, id);
      const store = useWorldStore.getState();
      if (store.heldItem !== null) return false;
      playerRuntime.pickupAnimStartedAt = Date.now();
      audioManager.playItemPickup();
      networkAdapter.setHeldItem?.('coffee');
      useWorldStore.setState({ heldItem: 'coffee' });
      worldBindings.recordActivityEvent('morning_start');
      return true;
    },
    async interactWithItem(request, id) {
      const network = networkAdapter;
      const actor = network.localPlayerId;
      const item = worldInteractionRegistry.getTarget(request.instanceId)?.metadata?.placedItem;
      const behavior = item?.behaviors.find((entry) => entry.id === request.behaviorId);
      const state = item?.instance.behaviors[request.behaviorId] ?? behavior?.initialState;
      const result = item?.worldObjectId
        ? await network.submitWorldAction?.(
            {
              type: 'interact-object',
              objectId: item.worldObjectId,
              behaviorId: request.behaviorId,
              expectedRevision: item.worldObjectRevision ?? Math.max(1, request.expectedVersion),
              input: request.input,
            },
            id,
          )
        : await network.submitWorldAction?.({ type: 'item-behavior', ...request }, id);
      if (!result?.ok || actor !== network.localPlayerId)
        return {
          ok: false,
          reasonVi:
            result?.error === 'OUT_OF_REACH'
              ? 'Hãy đến gần vật phẩm hơn.'
              : result?.error === 'ITEM_STATE_CHANGED' || result?.error === 'REVISION_CONFLICT'
                ? 'Trạng thái đã thay đổi. Hãy thử lại.'
                : 'Không thể tương tác với vật phẩm.',
        };
      if (behavior?.type === 'toggle') audioManager.playItemSwitch(!state);
      if (behavior?.type === 'play') {
        if (state) audioManager.stopRadio(request.instanceId);
        else audioManager.startRadio(request.instanceId);
      }
      if (behavior?.id === 'time' && behavior.type === 'display') {
        const { now, timeZone } = worldBindings.officeTime();
        worldBindings.notify(`Giờ văn phòng ${formatOfficeClock(now, timeZone)}`, 'info');
      } else worldBindings.notify('Đã tương tác với vật phẩm.', 'success');
      return { ok: true };
    },
    openAnnouncements: () => {
      movementCoordinator.cancel('modal-open');
      openAnnouncementBoardOverlay(() => useWorldStore.getState().screen === 'playing');
    },
    openMeetingProjector: () => {
      movementCoordinator.cancel('modal-open');
      const opener = document.activeElement;
      useOfficeOverlayStore.getState().setActiveModal('meetingNotes', {
        focus() {
          if (opener instanceof HTMLElement && opener !== document.body) opener.focus({ preventScroll: true });
          if (document.activeElement !== opener || opener === document.body) {
            document.querySelector<HTMLElement>('[data-testid="dock-office-menu-btn"]')?.focus({ preventScroll: true });
          }
        },
      });
    },
    openGomoku: () => {
      movementCoordinator.cancel('modal-open');
      worldBindings.selectGame('gomoku');
      useOfficeOverlayStore.getState().setActiveModal('gameCenter');
    },
    openArcadeGame: (gameId) => {
      movementCoordinator.cancel('modal-open');
      worldBindings.selectGame(gameId);
      useOfficeOverlayStore.getState().setActiveModal('gameCenter');
    },
    collectHiddenObject: async (hiddenObjectId, interactionId) => {
      if (movementCoordinator.isActive() || playerRuntime.autoApproachActive) {
        movementCoordinator.cancel('explicit');
        clearAutoApproachRuntime();
        playerRuntime.vx = 0;
        playerRuntime.vz = 0;
      }
      const network = networkAdapter;
      const target = worldInteractionRegistry.getTarget(hiddenObjectId);
      const actor = worldBindings.identity.getSession(network.localPlayerId);
      const isCurrent = () =>
        networkAdapter === network &&
        worldBindings.identity.getSession(network.localPlayerId) === actor &&
        useWorldStore.getState().screen === 'playing';
      const authoritativePose = () => (network.mode === 'multiplayer' ? network.getLocalPose?.() : undefined);
      const outsidePickupRange = (pose: { x: number; z: number }) =>
        target !== undefined && Math.hypot(pose.x - target.worldX, pose.z - target.worldZ) > target.interactRadius;
      const waitingForPose = () => {
        if (playerRuntime.isMoving) return true;
        if (network.mode !== 'multiplayer') return false;
        const pose = authoritativePose();
        return !pose || pose.isMoving || outsidePickupRange(pose);
      };
      const deadline = performance.now() + HIDDEN_PICKUP_MAX_WAIT_MS;
      while (waitingForPose() && performance.now() < deadline) {
        if (!(await waitForHiddenPickup(deadline, waitingForPose, isCurrent))) return { ok: false, notified: true };
      }
      if (!isCurrent()) return { ok: false, notified: true };
      const pose = authoritativePose();
      if (pose && !pose.isMoving && outsidePickupRange(pose)) {
        return { ok: false, reasonVi: 'Hãy tiến lại gần vật phẩm rồi thử lại.' };
      }
      return worldBindings.collectHiddenObject(hiddenObjectId, interactionId);
    },
    openDeskEditor: () => {
      movementCoordinator.cancel('modal-open');
      useOfficeOverlayStore.getState().setActiveModal('deskEditor');
    },
    inspectDesk: (deskId) => {
      worldBindings.inspectDesk(deskId);
    },
    selectCharacter: (npcId) => {
      useOfficeOverlayStore.getState().selectCharacter(npcId);
    },
    approachCharacter: (npcId) => {
      return useWorldStore.getState().approachCharacter(npcId);
    },
    interactWithPet: (petId, _petNameVi) => {
      if (localPetPos?.id !== petId || useWorldProjection.getState().equippedPet?.petId !== petId) {
        return { ok: false, reasonVi: 'Thú cưng này hiện không có mặt.' };
      }
      useSelectedWorldItem.setState({ id: `pet:${petId}` });
      const result = executeLocalPetAction(petId, 'pet');
      if (!result.ok) {
        // Still allow opening the contextual pet action panel even during brief cooldown so player can choose Follow/Rest
        return { ok: true };
      }
      return { ok: true };
    },
  });
}

/**
 * Keeps dynamic targets (remaining daily hidden objects & NPC positions) synced in the registry.
 */
export function syncDynamicWorldTargets(): void {
  ensureOfficeInteractionRuntimeInitialized();

  const projection = useWorldProjection.getState();
  syncPlacedItemTargets();
  const hidden = worldBindings.getRemainingDailyHiddenObjects();
  const remotes = projection.remotePlayers.map((player) => networkAdapter.getRemotePose?.(player.id) ?? player);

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
        interactRadius: HIDDEN_INTERACTION_RADIUS,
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
}

function syncPlacedItemTargets(): void {
  const items = getPlacedItemTargets(useWorldProjection.getState());
  if (items !== registeredItems) {
    for (const target of registeredItems ?? []) worldInteractionRegistry.unregisterTarget(target.id);
    for (const target of items) worldInteractionRegistry.upsertTarget(target);
    registeredItems = items;
  }
}

/**
 * Builds a fresh immutable snapshot of live world state for pure resolution & revalidation.
 */
export function createLiveInteractionSnapshot(occupiedChairSet?: ReadonlySet<string>): InteractionWorldSnapshot {
  const game = useWorldStore.getState();
  const projection = useWorldProjection.getState();
  const ui = useOverlayUiStore.getState();

  const inputLocked =
    game.screen !== 'playing' ||
    useOfficeOverlayStore.getState().activeModal !== null ||
    projection.chatOpen ||
    ui.controlsHelpOpen ||
    !inputManager.contextManager.isWorldPointerAllowed();

  const occupied = occupiedChairSet ?? new Set(Object.keys(game.occupiedChairs));

  return {
    playerId: networkAdapter.localPlayerId,
    sessionUser: worldBindings.identity.getSession(networkAdapter.localPlayerId),
    playerX: playerRuntime.x,
    playerZ: playerRuntime.z,
    sittingChairId: game.sittingChairId,
    heldItem: game.heldItem,
    inputLocked,
    lightingMode: game.lightingMode,
    occupiedChairIds: occupied,
    snapSlots: OFFICE_MAP_DATA.snapSlots,
    snapSlotStates: game.snapSlotStates,
    deskLayouts: projection.deskLayouts,
    claimedDeskId: projection.claimedDeskId,
    collectedHiddenObjectIds: new Set(projection.collectedHiddenIds),
  };
}

/**
 * Resolves the active proximity E-key / ContextActionPill interaction.
 */
export function resolveLiveContextualInteraction(occupiedChairSet?: ReadonlySet<string>): InteractionResolution | null {
  syncDynamicWorldTargets();
  const snap = createLiveInteractionSnapshot(occupiedChairSet);
  // Keyboard E-key also respects popover focus lock
  if (!inputManager.contextManager.isWorldKeyboardAllowed()) {
    return null;
  }
  return resolveWorldContextualInteraction(worldInteractionRegistry.getAllTargets(), snap);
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
  const resolved = resolveWorldContextualInteraction(worldInteractionRegistry.getAllTargets(), snap);
  if (resolved?.targetType === 'placed-item') {
    useSelectedWorldItem.setState({ id: resolved.targetId });
    return { ok: true, phase: 'target-selected', targetId: resolved.targetId };
  }
  return interactionCoordinator.triggerContextual(snap);
}

/**
 * Single semantic entry point for clicking any 3D world target.
 */
export function handleWorldTargetClick(
  targetId: string,
  choice?: { behaviorId: string; input?: ItemBehaviorValue },
): InteractionExecutionOutcome {
  syncDynamicWorldTargets();
  audioManager.unlockFromUserGesture();
  const game = useWorldStore.getState();
  if (game.screen !== 'playing' || !inputManager.contextManager.isWorldPointerAllowed()) {
    return { ok: false, phase: 'failed' };
  }

  const target = worldInteractionRegistry.getTarget(targetId);
  if (!choice && target?.type === 'placed-item') {
    useSelectedWorldItem.setState({ id: targetId });
    return { ok: true, phase: 'target-selected', targetId };
  }
  if (!choice) useSelectedWorldItem.setState({ id: null });
  const snap = createLiveInteractionSnapshot();
  const outcome = interactionCoordinator.interactWithTarget(
    targetId,
    snap,
    getActiveOfficeMap(),
    () => {
      if (useWorldStore.getState().sittingChairId) {
        useWorldStore.getState().toggleSitChair();
      }
    },
    choice,
  );

  if (!outcome.ok && outcome.reasonVi && outcome.phase === 'failed') {
    worldBindings.notify(outcome.reasonVi, 'warning');
  }

  return outcome;
}

/**
 * Click-to-Walk entry point for clicking walkable office floor.
 */
export function handleFloorWalkClick(worldX: number, worldZ: number): boolean {
  ensureOfficeInteractionRuntimeInitialized();
  audioManager.unlockFromUserGesture();
  const game = useWorldStore.getState();
  if (game.screen !== 'playing' || !inputManager.contextManager.isWorldPointerAllowed()) {
    return false;
  }

  useSelectedWorldItem.setState({ id: null });
  // Cancel any pending object interaction cleanly
  interactionCoordinator.cancel();

  // Stand up first if seated so Click-to-Walk always responds predictably
  if (game.sittingChairId) {
    game.toggleSitChair();
  }

  return startFloorWalk(worldX, worldZ);
}

export function startFloorWalk(worldX: number, worldZ: number): boolean {
  const res = movementCoordinator.walkToFloorPoint(
    playerRuntime.x,
    playerRuntime.z,
    worldX,
    worldZ,
    getActiveOfficeMap(),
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
export function handleWorldTargetHover(targetId: string, screenX: number, screenY: number): void {
  syncDynamicWorldTargets();
  const game = useWorldStore.getState();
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

async function submitOfficeProp(action: OfficePropAction, interactionId: string): Promise<boolean> {
  const actor = worldBindings.identity.getSession(networkAdapter.localPlayerId);
  const network = networkAdapter;
  if (!network.interactWithProp) return false;
  const result = await network.interactWithProp(action, interactionId);
  if (!result.ok || actor !== worldBindings.identity.getSession(networkAdapter.localPlayerId)) return false;
  if (action.type === 'place') audioManager.playItemPlace();
  else {
    playerRuntime.pickupAnimStartedAt = Date.now();
    audioManager.playItemPickup();
  }
  return true;
}
