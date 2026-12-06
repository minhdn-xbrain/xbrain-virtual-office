import type { OfficeMapData } from '../types/worldTypes';
import { findWalkablePath, hasWalkableLine, isPointBlocked, type GridPoint } from './navigation';
import { resolveMovementWithCollision } from './movement';

export const PET_RADIUS = 0.24;
export const PET_MAX_SPEED = 4.55;

export type PetNavigationMap = Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders' | 'curvedCorner'>;
const angles = [0, 0.58, -0.58, 1.15, -1.15, 1.8, -1.8, Math.PI];
const distances = [1, 0.77, 1.25, 0.58, 1.55, 2.1];
const ARRIVAL = 0.19;

export function isSafePetPoint(point: GridPoint, map: PetNavigationMap) {
  return !isPointBlocked(point.x, point.z, PET_RADIUS, map);
}

export function findSafePetSpot(
  x: number,
  z: number,
  yaw: number,
  distance: number,
  map: PetNavigationMap,
  from?: GridPoint,
): GridPoint | null {
  for (const ratio of distances) {
    for (const angle of angles) {
      const direction = yaw + Math.PI + angle;
      const point = { x: x + Math.sin(direction) * distance * ratio, z: z + Math.cos(direction) * distance * ratio };
      if (isSafePetPoint(point, map) && (!from || hasWalkableLine(from, point, map, PET_RADIUS))) return point;
    }
  }
  return null;
}

export interface PetRoute {
  map: PetNavigationMap;
  target: GridPoint;
  waypoints: readonly GridPoint[];
  index: number;
}

export interface PetTravel {
  route: PetRoute | null;
  replanIn: number;
  blockedFor: number;
  speed: number;
}

export function advancePetTravel(
  current: GridPoint & PetTravel,
  target: GridPoint | null,
  owner: GridPoint,
  minimumDistance: number,
  map: PetNavigationMap,
  dt: number,
  topSpeed: number,
  acceleration: number,
): GridPoint & PetTravel {
  let route = current.route?.map === map ? current.route : null;
  let replanIn = current.route && !route ? 0 : Math.max(0, current.replanIn - dt);
  const dx = target ? target.x - current.x : 0;
  const dz = target ? target.z - current.z : 0;
  const distance = Math.hypot(dx, dz);
  if (!target || distance <= ARRIVAL) {
    return { x: current.x, z: current.z, speed: 0, route: null, blockedFor: 0, replanIn: 0 };
  }

  if ((!route || Math.hypot(route.target.x - target.x, route.target.z - target.z) > 0.65) && replanIn === 0) {
    const path = findWalkablePath(current.x, current.z, target.x, target.z, map, PET_RADIUS);
    route = { map, target, waypoints: path, index: 0 };
    replanIn = path.length ? 0.36 : 0.7;
  }

  if (route?.waypoints.length && route.index < route.waypoints.length - 1) {
    const waypoint = route.waypoints[route.index];
    if (Math.hypot(current.x - waypoint.x, current.z - waypoint.z) < ARRIVAL) {
      route = { ...route, index: route.index + 1 };
    }
  }
  const waypoint = route?.waypoints[route.index];
  const direct = !waypoint || route?.waypoints.length === 1;
  const goal =
    direct && waypoint && Math.hypot(target.x - waypoint.x, target.z - waypoint.z) < 0.45 ? target : waypoint;
  const moveX = goal ? goal.x - current.x : 0;
  const moveZ = goal ? goal.z - current.z : 0;
  const length = Math.hypot(moveX, moveZ);
  const desired = Math.min(topSpeed, 0.38 + (direct ? distance : Math.max(length, 0.65)) * 3.4);
  const step = Math.min(length, (current.speed + (desired - current.speed) * (1 - Math.exp(-acceleration * dt))) * dt);
  const moved =
    length > 0.001
      ? resolveMovementWithCollision(
          current.x,
          current.z,
          (moveX / length) * step,
          (moveZ / length) * step,
          PET_RADIUS,
          map,
        )
      : current;
  const previousOwnerDistance = Math.hypot(current.x - owner.x, current.z - owner.z);
  const nextOwnerDistance = Math.hypot(moved.x - owner.x, moved.z - owner.z);
  const valid =
    nextOwnerDistance >= Math.min(minimumDistance, previousOwnerDistance - 0.001) && isSafePetPoint(moved, map);
  const point = valid ? moved : current;
  const progress = length - (goal ? Math.hypot(goal.x - point.x, goal.z - point.z) : 0);
  const blockedFor = !goal || progress < dt * 0.17 ? current.blockedFor + dt : Math.max(0, current.blockedFor - 2 * dt);
  return {
    x: point.x,
    z: point.z,
    speed: dt > 0 ? Math.hypot(point.x - current.x, point.z - current.z) / dt : 0,
    route: (blockedFor > 0.25 || !waypoint) && replanIn === 0 ? null : route,
    replanIn,
    blockedFor,
  };
}
