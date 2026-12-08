import { useOfficeOverlayStore } from '../../ui/overlay/useOfficeOverlayStore';
import { useWorldProjection } from '../store/useWorldProjection';
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { officeMapWithDoor } from '../engine/officeDoors';
import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../map/officeMapData';
import { audioManager } from '../engine/audioManager';
import { inputManager } from '../engine/input/InputManager';
import { findNearestAvailableChair, isWorkstationChair } from '../engine/interaction';
import {
  createLiveInteractionSnapshot,
  syncDynamicWorldTargets,
  interactionCoordinator,
  resolveLiveContextualInteraction,
} from '../engine/interaction/officeInteractionRuntime';
import {
  computeCameraRelativeMoveVector,
  dampAngle,
  findZoneAtPosition,
  PLAYER_MOVE_SPEED,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from '../engine/movement';
import { movementCoordinator } from '../engine/movement/MovementCoordinator';
import { cameraRuntime, clearAutoApproachRuntime, playerRuntime } from '../engine/playerRuntime';
import { useWorldStore } from '../store/useWorldStore';
import { networkAdapter } from '../store/worldBindings';

function syncMotion(): void {
  const { x, y, z, rotationY, vx, vz, sitting, isTyping, isMoving, pickupAnimStartedAt } = playerRuntime;
  const lookYaw =
    cameraRuntime.activeMode === 'firstPerson' ? Math.atan2(cameraRuntime.forwardX, cameraRuntime.forwardZ) : rotationY;
  const lookPitch = cameraRuntime.activeMode === 'firstPerson' ? cameraRuntime.pitch : 0;
  networkAdapter.updateMotion?.({
    x,
    y,
    z,
    rotationY,
    vx,
    vz,
    lookYaw,
    lookPitch,
    headYaw: Math.atan2(Math.sin(lookYaw - rotationY), Math.cos(lookYaw - rotationY)),
    headPitch: lookPitch,
    animation: sitting
      ? isTyping
        ? 'work'
        : 'sit'
      : Date.now() - pickupAnimStartedAt < 420
        ? 'pickup'
        : isMoving
          ? 'walk'
          : 'idle',
  });
}
import type { ContextualInteractionTarget, InteractionActionType } from '../types/worldTypes';

function toContextualInteractionTarget(
  res: ReturnType<typeof resolveLiveContextualInteraction>,
): ContextualInteractionTarget | null {
  if (!res) return null;
  if (
    res.actionId === 'SelectCharacter' ||
    res.actionId === 'ApproachCharacter' ||
    res.actionId === 'GiftCharacter' ||
    res.actionId === 'PetInteract'
  ) {
    return null;
  }
  return {
    type: res.actionId as InteractionActionType,
    targetId: res.actionId === 'OpenArcadeStation' && res.metadata?.gameId ? res.metadata.gameId : res.targetId,
    hintVi: res.hintVi,
    worldX: res.worldX,
    worldZ: res.worldZ,
  };
}

/**
 * Centralized player movement & frame simulation controller.
 * Keyboard/pointer event ingestion is owned by InputManager + UiInputBridge;
 * pathing & arrival revalidation are owned by MovementCoordinator + InteractionCoordinator.
 */
export function PlayerController() {
  const netSyncAccumRef = useRef(0);
  const occupiedObjRef = useRef<Record<string, string> | null>(null);
  const occupiedSetRef = useRef<Set<string>>(new Set());
  const lastSittingDsRef = useRef('');
  const lastHeldDsRef = useRef('');
  const lastZoneDsRef = useRef('');
  const lastPosDsRef = useRef('');

  const publishPose = () => {
    const nextPos = `${playerRuntime.x.toFixed(2)},${playerRuntime.z.toFixed(2)}`;
    if (lastPosDsRef.current !== nextPos) {
      lastPosDsRef.current = nextPos;
      document.body.dataset.playerPos = nextPos;
    }
  };

  useFrame((_, rawDelta) => {
    const store = useWorldStore.getState();
    if (store.screen !== 'playing') return;

    const dt = Math.min(rawDelta, 0.05);

    // Sync held Q/R camera rotation intents from centralized InputManager
    const camRot = inputManager.getHeldCameraRotation();
    cameraRuntime.rotateLeft = camRot.rotateLeft;
    cameraRuntime.rotateRight = camRot.rotateRight;

    networkAdapter.tickPresentation?.(dt);

    // Reuse cached occupiedChairIds Set unless occupiedChairs reference changed
    if (occupiedObjRef.current !== store.occupiedChairs) {
      occupiedObjRef.current = store.occupiedChairs;
      const s = occupiedSetRef.current;
      s.clear();
      for (const k in store.occupiedChairs) {
        if (Object.prototype.hasOwnProperty.call(store.occupiedChairs, k)) {
          s.add(k);
        }
      }
    }
    const occupiedSet = occupiedSetRef.current;

    const worldKeyboardAllowed = inputManager.contextManager.isWorldKeyboardAllowed();

    // Do not predict a walk that cannot reach the room. The authoritative reconnect pose still applies.
    const movementReady = networkAdapter.isMovementReady?.() !== false;
    if (!movementReady) {
      movementCoordinator.cancel('explicit');
      clearAutoApproachRuntime();
      publishPose();
    }

    // Block walking while reconnecting, sitting, typing in chat, or inside any blocking modal.
    if (
      !movementReady ||
      store.sittingChairId ||
      useWorldProjection.getState().chatOpen ||
      useOfficeOverlayStore.getState().activeModal !== null ||
      !worldKeyboardAllowed
    ) {
      playerRuntime.vx = 0;
      playerRuntime.vz = 0;
      playerRuntime.isMoving = false;
      playerRuntime.speed = 0;
      if (store.sittingChairId) {
        const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === store.sittingChairId);
        playerRuntime.isTyping = isWorkstationChair(chair, store.snapSlotStates, OFFICE_MAP_DATA.desks);
        store.setActivityStatus('sitting');
      } else {
        playerRuntime.isTyping = false;
        store.setActivityStatus('idle');
      }

      syncMotion();
      const resolved = resolveLiveContextualInteraction(occupiedSet);
      store.setActiveInteraction(toContextualInteractionTarget(resolved));

      const nextSitting = store.sittingChairId ? 'true' : 'false';
      const nextHeld = store.heldItem ?? 'none';
      if (lastSittingDsRef.current !== nextSitting) {
        lastSittingDsRef.current = nextSitting;
        document.body.dataset.sitting = nextSitting;
      }
      if (lastHeldDsRef.current !== nextHeld) {
        lastHeldDsRef.current = nextHeld;
        document.body.dataset.heldItem = nextHeld;
      }
      return;
    }

    const heldMove = inputManager.getHeldMovement();
    const manualVec = computeCameraRelativeMoveVector(heldMove, cameraRuntime.forwardX, cameraRuntime.forwardZ);

    let desiredDx = manualVec.dx;
    let desiredDz = manualVec.dz;
    let isIntentMoving = manualVec.moving;
    let intendedYaw = manualVec.facingYaw;

    // Unified MovementCoordinator (Click-to-Walk & Object/NPC Auto-Approach)
    if (manualVec.moving && (movementCoordinator.isActive() || playerRuntime.autoApproachActive)) {
      movementCoordinator.cancel('manual-input');
      clearAutoApproachRuntime();
    } else if (!manualVec.moving && movementCoordinator.isActive()) {
      const stepRes = movementCoordinator.step(playerRuntime.x, playerRuntime.z);
      if (stepRes.moving) {
        desiredDx = stepRes.dirX;
        desiredDz = stepRes.dirZ;
        isIntentMoving = true;
        intendedYaw = stepRes.facingYaw;
        playerRuntime.autoApproachActive = true;
      } else if (stepRes.arrived) {
        if (stepRes.finalFaceYaw !== null) {
          playerRuntime.rotationY = stepRes.finalFaceYaw;
        }
        clearAutoApproachRuntime();
        if (stepRes.arrivedMode === 'approach-target' && stepRes.arrivedTargetId) {
          syncDynamicWorldTargets();
          const freshSnap = createLiveInteractionSnapshot(occupiedSet);
          interactionCoordinator.handleApproachArrival(stepRes.arrivedTargetId, freshSnap);
        }
      } else {
        clearAutoApproachRuntime();
      }
    }

    // Snappy acceleration/deceleration so movement feels responsive without slipperiness
    const moveSpeed = movementCoordinator.isActive() ? PLAYER_MOVE_SPEED * 0.9 : PLAYER_MOVE_SPEED;
    const targetVx = isIntentMoving ? desiredDx * moveSpeed : 0;
    const targetVz = isIntentMoving ? desiredDz * moveSpeed : 0;
    const accelLambda = isIntentMoving ? 22 : 28;
    const velFactor = 1 - Math.exp(-accelLambda * dt);

    playerRuntime.vx += (targetVx - playerRuntime.vx) * velFactor;
    playerRuntime.vz += (targetVz - playerRuntime.vz) * velFactor;

    if (!isIntentMoving && Math.hypot(playerRuntime.vx, playerRuntime.vz) < 0.05) {
      playerRuntime.vx = 0;
      playerRuntime.vz = 0;
    }

    const dispX = playerRuntime.vx * dt;
    const dispZ = playerRuntime.vz * dt;
    const dispLen = Math.hypot(dispX, dispZ);

    if (dispLen > 1e-4) {
      const prevX = playerRuntime.x;
      const prevZ = playerRuntime.z;

      const resolvedMove = resolveMovementWithCollision(
        prevX,
        prevZ,
        dispX,
        dispZ,
        PLAYER_RADIUS,
        officeMapWithDoor(
          useWorldProjection
            .getState()
            .replicatedWorld.entities.some((entity) => entity.id === OFFICE_MEETING_DOOR.id && entity.active === false),
        ),
      );

      const movedX = resolvedMove.x - prevX;
      const movedZ = resolvedMove.z - prevZ;
      const movedDist = Math.hypot(movedX, movedZ);

      playerRuntime.x = resolvedMove.x;
      playerRuntime.z = resolvedMove.z;

      if (isIntentMoving) {
        const targetYaw = movedDist > 0.002 ? Math.atan2(movedX, movedZ) : intendedYaw;
        playerRuntime.rotationY = dampAngle(playerRuntime.rotationY, targetYaw, 14, dt);
      }

      playerRuntime.isMoving = movedDist > 0.0005;
      playerRuntime.speed = movedDist / Math.max(dt, 0.001);
      // Sync stride cycle to real ground distance traveled (zero foot skating)
      playerRuntime.walkPhase += movedDist * 3.8;

      if (playerRuntime.isMoving && movedDist > 0.008) {
        audioManager.playFootstep();
      }

      store.setActivityStatus(playerRuntime.isMoving ? 'walking' : 'idle');
    } else {
      playerRuntime.isMoving = false;
      playerRuntime.speed = 0;
      store.setActivityStatus('idle');
    }

    // Resolve centralized E-key / ContextActionPill interaction + nearbyChairId
    const nearbyChair = findNearestAvailableChair(
      playerRuntime.x,
      playerRuntime.z,
      OFFICE_MAP_DATA.chairs,
      occupiedSet,
      store.sittingChairId,
    );
    store.setNearbyChairId(nearbyChair?.id ?? null);

    const resolvedCtx = resolveLiveContextualInteraction(occupiedSet);
    store.setActiveInteraction(toContextualInteractionTarget(resolvedCtx));

    // Check current office zone (automatically updates proximity vs meeting:A03 chat channel)
    const zone = findZoneAtPosition(playerRuntime.x, playerRuntime.z, OFFICE_MAP_DATA.zones);
    if (zone) {
      store.setCurrentZone(zone);
    }

    syncMotion();
    netSyncAccumRef.current += dt;
    if (netSyncAccumRef.current >= 0.1) {
      netSyncAccumRef.current = 0;
      publishPose();
      const nextSitting = store.sittingChairId ? 'true' : 'false';
      const nextHeld = store.heldItem ?? 'none';
      const nextZone = zone?.id ?? '';
      if (lastSittingDsRef.current !== nextSitting) {
        lastSittingDsRef.current = nextSitting;
        document.body.dataset.sitting = nextSitting;
      }
      if (lastHeldDsRef.current !== nextHeld) {
        lastHeldDsRef.current = nextHeld;
        document.body.dataset.heldItem = nextHeld;
      }
      if (lastZoneDsRef.current !== nextZone) {
        lastZoneDsRef.current = nextZone;
        document.body.dataset.zone = nextZone;
      }
    }
  });

  return null;
}
