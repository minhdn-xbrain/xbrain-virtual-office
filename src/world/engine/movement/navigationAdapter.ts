import type { OfficeMapData } from '../../types/worldTypes';
import { findActiveOfficePath, isCachedActiveOfficeMap } from '../dynamicCollision';
import { findSafeApproachPoint, findWalkablePath, isPointBlocked, type GridPoint } from '../navigation';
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

function planPath(fromX: number, fromZ: number, destX: number, destZ: number, map: OfficeMapData): GridPoint[] {
  if (isCachedActiveOfficeMap(map)) {
    return findActiveOfficePath(fromX, fromZ, destX, destZ);
  }
  return findWalkablePath(fromX, fromZ, destX, destZ, map);
}

/**
 * Adapter wrapping the pure A* grid pathfinder (src/world/engine/navigation.ts)
 * and incremental dynamic navigation grid for Click-to-Walk and Auto-Approach.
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

    const path = planPath(fromX, fromZ, destX, destZ, map);
    if (path.length === 0) {
      if (!usedFallback) {
        const safe = findSafeApproachPoint(targetX, targetZ, fromX, fromZ, map);
        if (safe) {
          const fallbackPath = planPath(fromX, fromZ, safe.x, safe.z, map);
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
    const path = planPath(fromX, fromZ, safe.x, safe.z, map);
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
