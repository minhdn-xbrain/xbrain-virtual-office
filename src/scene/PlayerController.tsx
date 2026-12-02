import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { findNearestAvailableChair } from '../engine/interaction';
import {
  computeCameraRelativeMoveVector,
  dampAngle,
  findZoneAtPosition,
  PLAYER_MOVE_SPEED,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from '../engine/movement';
import { cameraRuntime, playerRuntime } from '../engine/playerRuntime';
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
 * - Single keyboard listener (WASD/Arrows, V camera cycle, Q/R camera orbit, E chair sit/stand, 1-4 emotes, Enter/Esc chat)
 * - Camera-relative movement in Isometric, Third-Person, and First-Person modes
 * - Smooth responsive velocity + wall sliding collision + shortest-angle turning
 */
export function PlayerController() {
  const keysRef = useRef<Set<string>>(new Set());
  const netSyncAccumRef = useRef(0);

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

    const handleKeyDown = (e: KeyboardEvent) => {
      const store = useGameStore.getState();
      if (store.screen !== 'playing') return;

      const key = e.key;
      if (typeof key !== 'string') return;
      const lower = key.toLowerCase();

      // Escape always closes chat cleanly
      if (key === 'Escape') {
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

      // Never intercept keys typed into text inputs, textareas, or editable elements
      if (isEditableElement(e.target) || store.chatOpen) {
        return;
      }

      // Enter opens chat interface
      if (key === 'Enter') {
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

      // Movement keys (held)
      if (MOVEMENT_KEYS.has(lower)) {
        e.preventDefault();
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

      // E remains strictly reserved for chair sit / stand interaction
      if (lower === 'e') {
        e.preventDefault();
        store.toggleSitChair();
        return;
      }

      // 1-4 triggers emotes
      if (EMOTE_KEY_MAP[key]) {
        e.preventDefault();
        store.triggerEmote(EMOTE_KEY_MAP[key]);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (typeof e.key !== 'string') return;
      const lower = e.key.toLowerCase();
      keysRef.current.delete(lower);
      if (lower === 'q') cameraRuntime.rotateLeft = false;
      if (lower === 'r') cameraRuntime.rotateRight = false;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) clearKeys();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearKeys();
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

    // Block walking while sitting or typing in chat (camera rotation & switching remain active)
    if (store.sittingChairId || store.chatOpen) {
      playerRuntime.vx = 0;
      playerRuntime.vz = 0;
      playerRuntime.isMoving = false;
      playerRuntime.speed = 0;
      if (store.sittingChairId) {
        store.setActivityStatus('sitting');
      } else {
        store.setActivityStatus('idle');
      }
      document.body.dataset.sitting = store.sittingChairId ? 'true' : 'false';
      return;
    }

    const keys = keysRef.current;
    const moveVec = computeCameraRelativeMoveVector(
      {
        forward: keys.has('w') || keys.has('arrowup'),
        backward: keys.has('s') || keys.has('arrowdown'),
        left: keys.has('a') || keys.has('arrowleft'),
        right: keys.has('d') || keys.has('arrowright'),
      },
      cameraRuntime.forwardX,
      cameraRuntime.forwardZ,
    );

    // Snappy acceleration/deceleration so movement feels responsive without slipperiness
    const targetVx = moveVec.moving ? moveVec.dx * PLAYER_MOVE_SPEED : 0;
    const targetVz = moveVec.moving ? moveVec.dz * PLAYER_MOVE_SPEED : 0;
    const accelLambda = moveVec.moving ? 22 : 28;
    const velFactor = 1 - Math.exp(-accelLambda * dt);

    playerRuntime.vx += (targetVx - playerRuntime.vx) * velFactor;
    playerRuntime.vz += (targetVz - playerRuntime.vz) * velFactor;

    if (!moveVec.moving && Math.hypot(playerRuntime.vx, playerRuntime.vz) < 0.05) {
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

      if (moveVec.moving) {
        // Face actual slide direction when sliding briskly, otherwise intended movement direction
        const targetYaw =
          movedDist > 0.002 ? Math.atan2(movedX, movedZ) : moveVec.facingYaw;
        playerRuntime.rotationY = dampAngle(playerRuntime.rotationY, targetYaw, 14, dt);
      }

      playerRuntime.isMoving = movedDist > 0.0005;
      playerRuntime.speed = movedDist / Math.max(dt, 0.001);
      // Sync stride cycle to real ground distance traveled (zero foot skating)
      playerRuntime.walkPhase += movedDist * 3.8;

      store.setActivityStatus(playerRuntime.isMoving ? 'walking' : 'idle');
    } else {
      playerRuntime.isMoving = false;
      playerRuntime.speed = 0;
      store.setActivityStatus('idle');
    }

    // Check chair proximity
    const occupiedSet = new Set(Object.keys(store.occupiedChairs));
    const nearby = findNearestAvailableChair(
      playerRuntime.x,
      playerRuntime.z,
      OFFICE_MAP_DATA.chairs,
      occupiedSet,
      store.sittingChairId,
    );
    store.setNearbyChairId(nearby?.id ?? null);

    // Check current office zone
    const zone = findZoneAtPosition(
      playerRuntime.x,
      playerRuntime.z,
      OFFICE_MAP_DATA.zones,
    );
    if (zone) {
      store.setCurrentZone(zone);
    }

    // Sync transform to NetworkAdapter at ~10Hz
    netSyncAccumRef.current += dt;
    if (netSyncAccumRef.current >= 0.1) {
      netSyncAccumRef.current = 0;
      store.syncTransformToNetwork(
        playerRuntime.x,
        playerRuntime.y,
        playerRuntime.z,
        playerRuntime.rotationY,
      );
      document.body.dataset.playerPos = `${playerRuntime.x.toFixed(2)},${playerRuntime.z.toFixed(2)}`;
      document.body.dataset.sitting = store.sittingChairId ? 'true' : 'false';
    }
  });

  return null;
}
