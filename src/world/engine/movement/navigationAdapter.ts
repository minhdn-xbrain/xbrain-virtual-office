import type { OfficeMapData } from '../../types/worldTypes';
import {
  findSafeApproachPoint,
  findWalkablePath,
  isPointBlocked,
  type GridPoint,
} from '../navigation';
import { PLAYER_RADIUS } from '../movement.ts';

export type NavPoint = GridPoint;

export interface NavigationPathResult {
  ok: boolean;
  path: NavPoint[];
  destination: NavPoint | null;
  usedFallback: boolean;
}

export interface NavigationAdapter {
  isPointWalkable(x: number, z: number, map: OfficeMapData): boolean;
  planFloorWalk(
    fromX: number,
    fromZ: number,
    targetX: number,
    targetZ: number,
    map: OfficeMapData,
  ): NavigationPathResult;
  planTargetApproach(
    fromX: number,
    fromZ: number,
    targetX: number,
    targetZ: number,
    map: OfficeMapData,
  ): NavigationPathResult;
}

/**
 * Adapter wrapping the existing pure A* grid pathfinder (src/engine/navigation.ts)
 * for both Click-to-Walk and Object/NPC Auto-Approach without altering map collision rules.
 */
export const officeNavigationAdapter: NavigationAdapter = {
  isPointWalkable(x, z, map) {
    return !isPointBlocked(x, z, PLAYER_RADIUS, map);
  },

  planFloorWalk(fromX, fromZ, targetX, targetZ, map) {
    let destX = targetX;
    let destZ = targetZ;
    let usedFallback = false;

    if (isPointBlocked(destX, destZ, PLAYER_RADIUS, map)) {
      const safe = findSafeApproachPoint(destX, destZ, fromX, fromZ, map);
      if (!safe) {
        return { ok: false, path: [], destination: null, usedFallback: true };
      }
      destX = safe.x;
      destZ = safe.z;
      usedFallback = true;
    }

    const path = findWalkablePath(fromX, fromZ, destX, destZ, map);
    if (path.length === 0) {
      // Try safe fallback even if direct A* cell was enclosed
      if (!usedFallback) {
        const safe = findSafeApproachPoint(targetX, targetZ, fromX, fromZ, map);
        if (safe) {
          const fallbackPath = findWalkablePath(fromX, fromZ, safe.x, safe.z, map);
          if (fallbackPath.length > 0) {
            return {
              ok: true,
              path: fallbackPath,
              destination: fallbackPath[fallbackPath.length - 1],
              usedFallback: true,
            };
          }
        }
      }
      return { ok: false, path: [], destination: null, usedFallback };
    }

    return {
      ok: true,
      path,
      destination: path[path.length - 1],
      usedFallback,
    };
  },

  planTargetApproach(fromX, fromZ, targetX, targetZ, map) {
    const safe = findSafeApproachPoint(targetX, targetZ, fromX, fromZ, map);
    if (!safe) {
      return { ok: false, path: [], destination: null, usedFallback: true };
    }
    const path = findWalkablePath(fromX, fromZ, safe.x, safe.z, map);
    if (path.length === 0) {
      return { ok: false, path: [], destination: null, usedFallback: true };
    }
    return {
      ok: true,
      path,
      destination: path[path.length - 1],
      usedFallback: false,
    };
  },
};
