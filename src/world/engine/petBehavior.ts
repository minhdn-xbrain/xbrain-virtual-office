import type { OfficeMapData } from '../types/worldTypes';
import type { PetBehaviorMode } from '../../kernel/types/inventory';
import {
  circleIntersectsAABB,
  dampAngle,
  isOutsideCurvedCorner,
  resolveMovementWithCollision,
} from './movement';

export const PET_RADIUS = 0.24;
export const PET_FOLLOW_TARGET_DIST = 1.18;
export const PET_FOLLOW_MIN_DIST = 0.95;
export const PET_REST_IDLE_SECONDS = 4.0;
export const PET_MAX_SPEED = 4.2;
export const PET_TELEPORT_SNAP_DIST = 7.5;

export interface PetSimState {
  x: number;
  z: number;
  yaw: number;
  behavior: PetBehaviorMode;
  idleTimerSec: number;
  walkPhase: number;
  isMoving: boolean;
}

export interface PetOwnerContext {
  x: number;
  z: number;
  yaw: number;
  isMoving: boolean;
  sitting: boolean;
  claimedDeskPos?: { x: number; z: number } | null;
}

export function createInitialPetSimState(ownerX: number, ownerZ: number, ownerYaw: number): PetSimState {
  return {
    x: ownerX - Math.sin(ownerYaw) * PET_FOLLOW_TARGET_DIST,
    z: ownerZ - Math.cos(ownerYaw) * PET_FOLLOW_TARGET_DIST,
    yaw: ownerYaw,
    behavior: 'follow',
    idleTimerSec: 0,
    walkPhase: 0,
    isMoving: false,
  };
}

/**
 * Finds the nearest collision-free spot around an anchor for pet spawn, teleport catch-up, or resting.
 */
export function findSafePetSpot(
  anchorX: number,
  anchorZ: number,
  preferredYaw: number,
  dist: number,
  map: Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders' | 'curvedCorner'>,
): { x: number; z: number } {
  const angleOffsets = [
    Math.PI,
    Math.PI * 0.75,
    -Math.PI * 0.75,
    Math.PI * 0.5,
    -Math.PI * 0.5,
    Math.PI * 0.25,
    -Math.PI * 0.25,
    0,
  ];
  const minX = -map.halfWidth + PET_RADIUS + 0.25;
  const maxX = map.halfWidth - PET_RADIUS - 0.25;
  const minZ = -map.halfDepth + PET_RADIUS + 0.25;
  const maxZ = map.halfDepth - PET_RADIUS - 0.25;

  for (const off of angleOffsets) {
    const a = preferredYaw + off;
    const cx = anchorX + Math.sin(a) * dist;
    const cz = anchorZ + Math.cos(a) * dist;
    if (cx < minX || cx > maxX || cz < minZ || cz > maxZ) continue;
    if (isOutsideCurvedCorner(cx, cz, PET_RADIUS, map.curvedCorner)) continue;
    const blocked = map.colliders.some((box) => circleIntersectsAABB(cx, cz, PET_RADIUS, box));
    if (!blocked) {
      return { x: cx, z: cz };
    }
  }
  return { x: anchorX, z: anchorZ };
}

/**
 * Pure deterministic pet AI step:
 * - 'follow': trails 1.0–1.4m behind owner with full AABB collision avoidance.
 * - 'rest': enters rest when owner sits OR stays idle near their claimed desk >= 4s,
 *   settling cleanly on a collision-free spot beside chair/desk.
 */
export function computeNextPetState(
  current: PetSimState,
  owner: PetOwnerContext,
  map: Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders' | 'curvedCorner'>,
  rawDt: number,
): PetSimState {
  const dt = Math.min(Math.max(rawDt, 0), 0.1);

  const distToOwner = Math.hypot(owner.x - current.x, owner.z - current.z);

  // Teleport catch-up if owner jumped across zones
  if (distToOwner > PET_TELEPORT_SNAP_DIST) {
    const snapped = findSafePetSpot(owner.x, owner.z, owner.yaw, PET_FOLLOW_TARGET_DIST, map);
    return {
      x: snapped.x,
      z: snapped.z,
      yaw: owner.yaw,
      behavior: owner.sitting ? 'rest' : 'follow',
      idleTimerSec: 0,
      walkPhase: current.walkPhase,
      isMoving: false,
    };
  }

  const nearClaimedDesk =
    owner.claimedDeskPos != null &&
    Math.hypot(owner.x - owner.claimedDeskPos.x, owner.z - owner.claimedDeskPos.z) <= 3.0;

  const nextIdleTimer = owner.isMoving
    ? 0
    : Math.min(20, current.idleTimerSec + dt);

  const shouldRest =
    owner.sitting || (!owner.isMoving && nearClaimedDesk && nextIdleTimer >= PET_REST_IDLE_SECONDS);

  const nextBehavior: PetBehaviorMode = shouldRest ? 'rest' : 'follow';

  const targetSpot = shouldRest
    ? findSafePetSpot(owner.x, owner.z, owner.yaw, 0.95, map)
    : findSafePetSpot(owner.x, owner.z, owner.yaw, PET_FOLLOW_TARGET_DIST, map);

  const dx = targetSpot.x - current.x;
  const dz = targetSpot.z - current.z;
  const distToTarget = Math.hypot(dx, dz);

  // Deadband so pet settles cleanly without jittering
  const stopThreshold = shouldRest ? 0.18 : 0.25;
  if (distToTarget <= stopThreshold || (!shouldRest && distToOwner <= PET_FOLLOW_MIN_DIST)) {
    const faceYaw = shouldRest ? owner.yaw : Math.atan2(owner.x - current.x, owner.z - current.z);
    return {
      x: current.x,
      z: current.z,
      yaw: dampAngle(current.yaw, Number.isFinite(faceYaw) ? faceYaw : current.yaw, 8, dt),
      behavior: nextBehavior,
      idleTimerSec: nextIdleTimer,
      walkPhase: current.walkPhase,
      isMoving: false,
    };
  }

  const speed = Math.min(PET_MAX_SPEED, Math.max(1.6, distToTarget * 2.4));
  const stepDist = Math.min(distToTarget, speed * dt);
  const moveX = (dx / distToTarget) * stepDist;
  const moveZ = (dz / distToTarget) * stepDist;

  const resolved = resolveMovementWithCollision(
    current.x,
    current.z,
    moveX,
    moveZ,
    PET_RADIUS,
    map,
  );

  const movedX = resolved.x - current.x;
  const movedZ = resolved.z - current.z;
  const movedDist = Math.hypot(movedX, movedZ);
  const isMoving = movedDist > 0.002;
  const desiredYaw = isMoving ? Math.atan2(movedX, movedZ) : current.yaw;

  return {
    x: resolved.x,
    z: resolved.z,
    yaw: dampAngle(current.yaw, desiredYaw, 12, dt),
    behavior: nextBehavior,
    idleTimerSec: nextIdleTimer,
    walkPhase: isMoving ? current.walkPhase + movedDist * 7.5 : current.walkPhase,
    isMoving,
  };
}
