import type { AABB, OfficeMapData, ZoneData } from '../types/game';

export const PLAYER_RADIUS = 0.34;
export const PLAYER_MOVE_SPEED = 4.4; // meters per second

export interface MoveInput {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
}

export interface MoveVector {
  dx: number;
  dz: number;
  moving: boolean;
  facingYaw: number;
}

/**
 * Computes normalized world-space movement relative to an isometric camera
 * looking from (+X, +Y, +Z) toward the origin (camera forward projected on XZ is (-1, -1)/sqrt(2),
 * camera right projected on XZ is (+1, -1)/sqrt(2)).
 */
export function computeIsometricMoveVector(input: MoveInput): MoveVector {
  const screenForward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const screenRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  if (screenForward === 0 && screenRight === 0) {
    return { dx: 0, dz: 0, moving: false, facingYaw: 0 };
  }

  // Camera sits at (+1, +Y, +1):
  // Screen UP   -> world (-1, -1) normalized
  // Screen RIGHT -> world (+1, -1) normalized
  const invSqrt2 = Math.SQRT1_2;
  const rawX = (-screenForward + screenRight) * invSqrt2;
  const rawZ = (-screenForward - screenRight) * invSqrt2;

  const len = Math.hypot(rawX, rawZ);
  const dx = len > 0 ? rawX / len : 0;
  const dz = len > 0 ? rawZ / len : 0;

  // Yaw where 0 faces +Z, PI/2 faces +X, PI faces -Z
  const facingYaw = Math.atan2(dx, dz);

  return { dx, dz, moving: true, facingYaw };
}

/**
 * Checks whether a circle at (x, z) with radius overlaps an AABB.
 */
export function circleIntersectsAABB(
  x: number,
  z: number,
  radius: number,
  box: AABB,
): boolean {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const distX = x - closestX;
  const distZ = z - closestZ;
  return distX * distX + distZ * distZ < radius * radius;
}

/**
 * Resolves circle-vs-AABB overlaps iteratively so the player slides smoothly
 * along walls and furniture without tunneling or getting stuck.
 */
export function resolveMovementWithCollision(
  currentX: number,
  currentZ: number,
  deltaX: number,
  deltaZ: number,
  radius: number,
  map: Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders'>,
): { x: number; z: number } {
  const minXBound = -map.halfWidth + radius + 0.28;
  const maxXBound = map.halfWidth - radius - 0.28;
  const minZBound = -map.halfDepth + radius + 0.28;
  const maxZBound = map.halfDepth - radius - 0.28;

  let nextX = Math.max(minXBound, Math.min(maxXBound, currentX + deltaX));
  let nextZ = Math.max(minZBound, Math.min(maxZBound, currentZ + deltaZ));

  // Two passes resolve corner intersections cleanly
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < map.colliders.length; i++) {
      const box = map.colliders[i];
      const closestX = Math.max(box.minX, Math.min(nextX, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(nextZ, box.maxZ));

      const dx = nextX - closestX;
      const dz = nextZ - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          nextX += (dx / dist) * overlap;
          nextZ += (dz / dist) * overlap;
        } else {
          // Center inside AABB: push out along shallowest axis
          const penLeft = Math.abs(nextX - box.minX);
          const penRight = Math.abs(box.maxX - nextX);
          const penTop = Math.abs(nextZ - box.minZ);
          const penBottom = Math.abs(box.maxZ - nextZ);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);

          if (minPen === penLeft) nextX = box.minX - radius;
          else if (minPen === penRight) nextX = box.maxX + radius;
          else if (minPen === penTop) nextZ = box.minZ - radius;
          else nextZ = box.maxZ + radius;
        }
      }
    }

    nextX = Math.max(minXBound, Math.min(maxXBound, nextX));
    nextZ = Math.max(minZBound, Math.min(maxZBound, nextZ));
  }

  return { x: nextX, z: nextZ };
}

/**
 * Shortest signed angular difference for smooth avatar yaw turning.
 */
export function dampAngle(
  current: number,
  target: number,
  lambda: number,
  dt: number,
): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  const factor = 1 - Math.exp(-lambda * dt);
  return current + diff * factor;
}

/**
 * Finds the office functional zone containing point (x, z).
 */
export function findZoneAtPosition(
  x: number,
  z: number,
  zones: ZoneData[],
): ZoneData | null {
  for (const zone of zones) {
    if (x >= zone.minX && x <= zone.maxX && z >= zone.minZ && z <= zone.maxZ) {
      return zone;
    }
  }
  return null;
}
