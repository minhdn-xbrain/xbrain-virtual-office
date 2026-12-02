import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { findNearestAvailableChair } from '../engine/interaction';
import {
  computeIsometricMoveVector,
  dampAngle,
  findZoneAtPosition,
  PLAYER_MOVE_SPEED,
  PLAYER_RADIUS,
  resolveMovementWithCollision,
} from '../engine/movement';
import { playerRuntime } from '../engine/playerRuntime';
import { useGameStore } from '../store/useGameStore';
import type { EmoteType } from '../types/game';

const EMOTE_KEY_MAP: Record<string, EmoteType> = {
  '1': 'wave',
  '2': 'happy',
  '3': 'clap',
  '4': 'thumbsup',
};

/**
 * Handles player keyboard input, camera-relative movement, wall/furniture collision,
 * chair proximity detection, and network transform sync.
 */
export function PlayerController() {
  const keysRef = useRef<Set<string>>(new Set());
  const netSyncAccumRef = useRef(0);

  useEffect(() => {
    const clearKeys = () => {
      keysRef.current.clear();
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

      // If typing inside an input element, let input handle keys normally
      if (isEditableElement(e.target)) {
        return;
      }

      // Enter opens chat interface
      if (key === 'Enter') {
        e.preventDefault();
        clearKeys();
        store.setChatOpen(true);
        return;
      }

      // Ignore repeated keydown for one-shot actions
      if (e.repeat) {
        if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(lower)) {
          keysRef.current.add(lower);
        }
        return;
      }

      // E interacts with chairs (sit / stand)
      if (lower === 'e') {
        e.preventDefault();
        store.toggleSitChair();
        return;
      }

      // 1-4 triggers emotes
      if (EMOTE_KEY_MAP[key]) {
        e.preventDefault();
        store.triggerEmote(EMOTE_KEY_MAP[key]);
        return;
      }

      // Movement keys
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(lower)) {
        e.preventDefault();
        keysRef.current.add(lower);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.key.toLowerCase());
    };

    const handleVisibilityChange = () => {
      if (document.hidden) clearKeys();
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearKeys);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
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

    // Block movement while sitting or typing in chat
    if (store.sittingChairId || store.chatOpen) {
      playerRuntime.isMoving = false;
      playerRuntime.speed = 0;
      if (store.sittingChairId) {
        store.setActivityStatus('sitting');
      } else {
        store.setActivityStatus('idle');
      }
      return;
    }

    const keys = keysRef.current;
    const moveVec = computeIsometricMoveVector({
      forward: keys.has('w') || keys.has('arrowup'),
      backward: keys.has('s') || keys.has('arrowdown'),
      left: keys.has('a') || keys.has('arrowleft'),
      right: keys.has('d') || keys.has('arrowright'),
    });

    if (moveVec.moving) {
      const stepX = moveVec.dx * PLAYER_MOVE_SPEED * dt;
      const stepZ = moveVec.dz * PLAYER_MOVE_SPEED * dt;
      const prevX = playerRuntime.x;
      const prevZ = playerRuntime.z;

      const resolved = resolveMovementWithCollision(
        prevX,
        prevZ,
        stepX,
        stepZ,
        PLAYER_RADIUS,
        OFFICE_MAP_DATA,
      );

      const movedDist = Math.hypot(resolved.x - prevX, resolved.z - prevZ);
      playerRuntime.x = resolved.x;
      playerRuntime.z = resolved.z;
      playerRuntime.rotationY = dampAngle(
        playerRuntime.rotationY,
        moveVec.facingYaw,
        14,
        dt,
      );
      playerRuntime.isMoving = movedDist > 0.0005;
      playerRuntime.speed = movedDist / Math.max(dt, 0.001);
      // Sync stride cycle to real ground distance traveled (zero foot skating!)
      playerRuntime.walkPhase += movedDist * 3.8;

      store.setActivityStatus('walking');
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
      // Expose live coordinates on body attributes for deterministic inspection
      document.body.dataset.playerPos = `${playerRuntime.x.toFixed(2)},${playerRuntime.z.toFixed(2)}`;
      document.body.dataset.sitting = store.sittingChairId ? 'true' : 'false';
    }
  });

  return null;
}
