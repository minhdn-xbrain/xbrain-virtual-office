import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ARCADE_STATIONS } from '../config/arcadeStations';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { audioManager } from '../engine/audioManager';
import {
  findNearestAvailableChair,
  isWorkstationChair,
  normalizeKeySafe,
  resolveContextualInteraction,
} from '../engine/interaction';
import {
  computeCameraRelativeMoveVector,
  dampAngle,
  findZoneAtPosition,
  PLAYER_MOVE_SPEED,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from '../engine/movement';
import {
  cameraRuntime,
  clearAutoApproachRuntime,
  playerRuntime,
} from '../engine/playerRuntime';
import { useEconomyStore } from '../store/useEconomyStore';
import { useGameStore } from '../store/useGameStore';
import type { EmoteType } from '../types/game';

const EMOTE_KEY_MAP: Record<string, EmoteType> = {
  '1': 'wave',
  '2': 'happy',
  '3': 'clap',
  '4': 'thumbsup',
};

const MOVEMENT_KEYS = new Set([
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
]);

/**
 * Centralized player input and movement controller:
 * - Single keyboard listener (WASD/Arrows, V camera cycle, Q/R camera orbit, centralized E interaction, 1-4 emotes, Enter/Esc chat & modals)
 * - Camera-relative movement in Isometric, Third-Person, and First-Person modes
 * - Smooth responsive velocity + wall sliding collision + shortest-angle turning
 * - Auto-approach path follower (immediately cancelled on any WASD press)
 * - Throttled Web Audio footsteps + NPC simulation tick
 */
export function PlayerController() {
  const keysRef = useRef<Set<string>>(new Set());
  const netSyncAccumRef = useRef(0);
  const occupiedObjRef = useRef<Record<string, string> | null>(null);
  const occupiedSetRef = useRef<Set<string>>(new Set());
  const lastSittingDsRef = useRef('');
  const lastHeldDsRef = useRef('');
  const lastZoneDsRef = useRef('');
  const lastPosDsRef = useRef('');

  useEffect(() => {
    const clearKeys = () => {
      keysRef.current.clear();
      cameraRuntime.rotateLeft = false;
      cameraRuntime.rotateRight = false;
    };

    const isEditableElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
    };

    const handlePointerGesture = () => {
      audioManager.unlockFromUserGesture();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const store = useGameStore.getState();
      if (store.screen !== 'playing') return;

      const lower = normalizeKeySafe(e.key);
      if (!lower) return;

      audioManager.unlockFromUserGesture();

      // Priority 1: Escape closes active modal, popover, character card, or chat in strict ownership order
      if (e.key === 'Escape') {
        if (store.activeModal !== null) {
          e.preventDefault();
          store.closeActiveModal();
          clearKeys();
          return;
        }
        if (store.profilePopoverOpen) {
          e.preventDefault();
          store.setProfilePopoverOpen(false);
          return;
        }
        if (store.zoneDropdownOpen) {
          e.preventDefault();
          store.setZoneDropdownOpen(false);
          return;
        }
        if (store.selectedCharacterId) {
          e.preventDefault();
          store.selectCharacter(null);
          return;
        }
        if (store.chatOpen) {
          e.preventDefault();
          store.setChatOpen(false);
          if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          clearKeys();
        }
        return;
      }

      // Lock ALL game controls while a modal or text input / chat is active
      if (store.activeModal !== null || isEditableElement(e.target) || store.chatOpen) {
        clearKeys();
        return;
      }

      // Enter opens chat interface
      if (e.key === 'Enter') {
        e.preventDefault();
        clearKeys();
        store.setChatOpen(true);
        return;
      }

      // Camera rotation keys Q (left) and R (right) — held keys, allowed while sitting
      if (lower === 'q') {
        e.preventDefault();
        cameraRuntime.rotateLeft = true;
        return;
      }
      if (lower === 'r') {
        e.preventDefault();
        cameraRuntime.rotateRight = true;
        return;
      }

      // Movement keys (held) — immediately cancels any active auto-approach!
      if (MOVEMENT_KEYS.has(lower)) {
        e.preventDefault();
        if (playerRuntime.autoApproachActive) {
          clearAutoApproachRuntime();
        }
        keysRef.current.add(lower);
        return;
      }

      // Ignore key repeat for one-shot actions below
      if (e.repeat) return;

      // V cycles camera modes (Isometric -> Third-Person -> First-Person -> Isometric), works while sitting
      if (lower === 'v') {
        e.preventDefault();
        store.cycleCameraMode();
        return;
      }

      // Centralized E-key contextual interaction resolver
      if (lower === 'e') {
        e.preventDefault();
        store.executeContextualInteraction();
        return;
      }

      // 1-4 triggers emotes
      if (EMOTE_KEY_MAP[e.key]) {
        e.preventDefault();
        store.triggerEmote(EMOTE_KEY_MAP[e.key]);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const lower = normalizeKeySafe(e.key);
      if (!lower) return;
      keysRef.current.delete(lower);
      if (lower === 'q') cameraRuntime.rotateLeft = false;
      if (lower === 'r') cameraRuntime.rotateRight = false;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) clearKeys();
    };

    window.addEventListener('pointerdown', handlePointerGesture);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearKeys();
      window.removeEventListener('pointerdown', handlePointerGesture);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearKeys);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  useFrame((_, rawDelta) => {
    const store = useGameStore.getState();
    if (store.screen !== 'playing') return;

    const dt = Math.min(rawDelta, 0.05);

    // Tick demo NPC simulation in adapter
    store.tickNetworkSimulation(dt);

    // Block walking while sitting, typing in chat, or inside any modal
    if (store.sittingChairId || store.chatOpen || store.activeModal !== null) {
      playerRuntime.vx = 0;
      playerRuntime.vz = 0;
      playerRuntime.isMoving = false;
      playerRuntime.speed = 0;
      if (store.sittingChairId) {
        const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === store.sittingChairId);
        playerRuntime.isTyping = isWorkstationChair(chair, store.snapSlotStates);
        store.setActivityStatus('sitting');
      } else {
        playerRuntime.isTyping = false;
        store.setActivityStatus('idle');
      }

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
      const ctxAction = resolveContextualInteraction({
        playerX: playerRuntime.x,
        playerZ: playerRuntime.z,
        sittingChairId: store.sittingChairId,
        heldItem: store.heldItem,
        activeModal: store.activeModal,
        chatOpen: store.chatOpen,
        lightingMode: store.lightingMode,
        occupiedChairIds: occupiedSetRef.current,
        chairs: OFFICE_MAP_DATA.chairs,
        snapSlots: OFFICE_MAP_DATA.snapSlots,
        snapSlotStates: store.snapSlotStates,
        deskLamps: OFFICE_MAP_DATA.deskLamps,
        deskLampStates: store.deskLampStates,
        interactables: OFFICE_MAP_DATA.interactables,
      });
      store.setActiveInteraction(ctxAction);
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

    const keys = keysRef.current;
    const manualVec = computeCameraRelativeMoveVector(
      {
        forward: keys.has('w') || keys.has('arrowup'),
        backward: keys.has('s') || keys.has('arrowdown'),
        left: keys.has('a') || keys.has('arrowleft'),
        right: keys.has('d') || keys.has('arrowright'),
      },
      cameraRuntime.forwardX,
      cameraRuntime.forwardZ,
    );

    let desiredDx = manualVec.dx;
    let desiredDz = manualVec.dz;
    let isIntentMoving = manualVec.moving;
    let intendedYaw = manualVec.facingYaw;

    // Auto-approach movement if active and no manual WASD pressed
    if (manualVec.moving && playerRuntime.autoApproachActive) {
      clearAutoApproachRuntime();
    } else if (!manualVec.moving && playerRuntime.autoApproachActive) {
      const path = playerRuntime.autoApproachPath;
      if (path.length > 0) {
        const nextWp = path[0];
        const dx = nextWp.x - playerRuntime.x;
        const dz = nextWp.z - playerRuntime.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.28) {
          path.shift();
          if (path.length === 0) {
            // Arrived: face the target character cleanly
            const fdx = playerRuntime.autoApproachFaceX - playerRuntime.x;
            const fdz = playerRuntime.autoApproachFaceZ - playerRuntime.z;
            if (Math.hypot(fdx, fdz) > 0.05) {
              playerRuntime.rotationY = Math.atan2(fdx, fdz);
            }
            clearAutoApproachRuntime();
          }
        } else {
          desiredDx = dx / dist;
          desiredDz = dz / dist;
          isIntentMoving = true;
          intendedYaw = Math.atan2(desiredDx, desiredDz);
        }
      } else {
        clearAutoApproachRuntime();
      }
    }

    // Snappy acceleration/deceleration so movement feels responsive without slipperiness
    const moveSpeed = playerRuntime.autoApproachActive ? PLAYER_MOVE_SPEED * 0.85 : PLAYER_MOVE_SPEED;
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

      const resolved = resolveMovementWithCollision(
        prevX,
        prevZ,
        dispX,
        dispZ,
        PLAYER_RADIUS,
        OFFICE_MAP_DATA,
      );

      const movedX = resolved.x - prevX;
      const movedZ = resolved.z - prevZ;
      const movedDist = Math.hypot(movedX, movedZ);

      playerRuntime.x = resolved.x;
      playerRuntime.z = resolved.z;

      if (isIntentMoving) {
        const targetYaw =
          movedDist > 0.002 ? Math.atan2(movedX, movedZ) : intendedYaw;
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

    // Resolve centralized E-key contextual interaction + keep nearbyChairId synced (zero-alloc Set reuse)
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
    const nearbyChair = findNearestAvailableChair(
      playerRuntime.x,
      playerRuntime.z,
      OFFICE_MAP_DATA.chairs,
      occupiedSet,
      store.sittingChairId,
    );
    store.setNearbyChairId(nearbyChair?.id ?? null);

    const ctxAction = resolveContextualInteraction({
      playerX: playerRuntime.x,
      playerZ: playerRuntime.z,
      sittingChairId: store.sittingChairId,
      heldItem: store.heldItem,
      activeModal: store.activeModal,
      chatOpen: store.chatOpen,
      lightingMode: store.lightingMode,
      occupiedChairIds: occupiedSet,
      chairs: OFFICE_MAP_DATA.chairs,
      snapSlots: OFFICE_MAP_DATA.snapSlots,
      snapSlotStates: store.snapSlotStates,
      deskLamps: OFFICE_MAP_DATA.deskLamps,
      deskLampStates: store.deskLampStates,
      interactables: OFFICE_MAP_DATA.interactables,
      arcadeStations: ARCADE_STATIONS,
      hiddenObjects: useEconomyStore.getState().getRemainingDailyHiddenObjects(),
    });
    store.setActiveInteraction(ctxAction);

    // Check current office zone (automatically updates proximity vs meeting:A03 chat channel)
    const zone = findZoneAtPosition(
      playerRuntime.x,
      playerRuntime.z,
      OFFICE_MAP_DATA.zones,
    );
    if (zone) {
      store.setCurrentZone(zone);
    }

    // Sync transform to NetworkAdapter at ~10Hz and only write changed dataset keys
    netSyncAccumRef.current += dt;
    if (netSyncAccumRef.current >= 0.1) {
      netSyncAccumRef.current = 0;
      store.syncTransformToNetwork(
        playerRuntime.x,
        playerRuntime.y,
        playerRuntime.z,
        playerRuntime.rotationY,
      );
      const nextPos = `${playerRuntime.x.toFixed(2)},${playerRuntime.z.toFixed(2)}`;
      const nextSitting = store.sittingChairId ? 'true' : 'false';
      const nextHeld = store.heldItem ?? 'none';
      const nextZone = zone?.id ?? '';
      if (lastPosDsRef.current !== nextPos) {
        lastPosDsRef.current = nextPos;
        document.body.dataset.playerPos = nextPos;
      }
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
