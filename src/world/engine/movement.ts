import type { AABB, OfficeMapData, ZoneData } from '../types/worldTypes';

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
 * Computes normalized horizontal world-space movement strictly relative to the
 * active camera's XZ forward direction (works identically across Isometric,
 * Third-Person, and First-Person modes at any camera rotation).
 */
export function computeCameraRelativeMoveVector(
  input: MoveInput,
  cameraForwardX: number,
  cameraForwardZ: number,
): MoveVector {
  const forwardAxis = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
  const rightAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);

  if (forwardAxis === 0 && rightAxis === 0) {
    return { dx: 0, dz: 0, moving: false, facingYaw: 0 };
  }

  const fLen = Math.hypot(cameraForwardX, cameraForwardZ);
  const fx = fLen > 1e-6 ? cameraForwardX / fLen : -Math.SQRT1_2;
  const fz = fLen > 1e-6 ? cameraForwardZ / fLen : -Math.SQRT1_2;

  // Horizontal right vector = forward x up(0,1,0) => (-fz, fx)
  const rx = -fz;
  const rz = fx;

  const rawX = fx * forwardAxis + rx * rightAxis;
  const rawZ = fz * forwardAxis + rz * rightAxis;

  const len = Math.hypot(rawX, rawZ);
  const dx = len > 1e-6 ? rawX / len : 0;
  const dz = len > 1e-6 ? rawZ / len : 0;

  // Yaw where 0 faces +Z, PI/2 faces +X, PI faces -Z
  const facingYaw = Math.atan2(dx, dz);

  return { dx, dz, moving: true, facingYaw };
}

/**
 * Preserved backward-compatible helper for default isometric camera orientation (+X, +Y, +Z).
 */
export function computeIsometricMoveVector(input: MoveInput): MoveVector {
  return computeCameraRelativeMoveVector(input, -Math.SQRT1_2, -Math.SQRT1_2);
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
 * Finds the deepest circle-vs-AABB collision normal & penetration depth at (x, z).
 */
function findDeepestCollision(
  x: number,
  z: number,
  radius: number,
  colliders: readonly AABB[],
): { nx: number; nz: number; overlap: number } | null {
  let deepestOverlap = 0;
  let bestNx = 0;
  let bestNz = 0;

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    const closestX = Math.max(box.minX, Math.min(x, box.maxX));
    const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));

    const dx = x - closestX;
    const dz = z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      let nx = 0;
      let nz = 0;
      let overlap = 0;

      if (distSq > 1e-10) {
        const dist = Math.sqrt(distSq);
        nx = dx / dist;
        nz = dz / dist;
        overlap = radius - dist;
      } else {
        // Circle center is inside the AABB: push out along shallowest axis
        const penLeft = Math.abs(x - box.minX);
        const penRight = Math.abs(box.maxX - x);
        const penTop = Math.abs(z - box.minZ);
        const penBottom = Math.abs(box.maxZ - z);
        const minPen = Math.min(penLeft, penRight, penTop, penBottom);

        if (minPen === penLeft) {
          nx = -1;
          nz = 0;
          overlap = penLeft + radius;
        } else if (minPen === penRight) {
          nx = 1;
          nz = 0;
          overlap = penRight + radius;
        } else if (minPen === penTop) {
          nx = 0;
          nz = -1;
          overlap = penTop + radius;
        } else {
          nx = 0;
          nz = 1;
          overlap = penBottom + radius;
        }
      }

      if (overlap > deepestOverlap) {
        deepestOverlap = overlap;
        bestNx = nx;
        bestNz = nz;
      }
    }
  }

  return deepestOverlap > 0 ? { nx: bestNx, nz: bestNz, overlap: deepestOverlap } : null;
}

/**
 * Checks whether a point (x, z) with given radius violates the building's curved NW corner boundary.
 */
export function isOutsideCurvedCorner(
  x: number,
  z: number,
  radius: number,
  curvedCorner: OfficeMapData['curvedCorner'],
): boolean {
  if (!curvedCorner) return false;
  const { centerX, centerZ, radius: curveR, wallThickness } = curvedCorner;
  if (x < centerX && z < centerZ) {
    const maxAllowed = curveR - wallThickness - radius;
    const dx = x - centerX;
    const dz = z - centerZ;
    return dx * dx + dz * dz > maxAllowed * maxAllowed;
  }
  return false;
}

/**
 * Resolves movement with true surface-normal wall sliding and substep anti-tunneling:
 * 1. Steps displacement in small safe substeps (<= radius * 0.45).
 * 2. Detects collision normal against existing AABB colliders AND curved NW perimeter.
 * 3. Strips the inward normal displacement component (dot(disp, n) < 0),
 *    preserving full tangential displacement so the player glides smoothly along walls.
 * 4. Enforces map boundaries and runs a final depenetration guard against corners.
 */
export function resolveMovementWithCollision(
  currentX: number,
  currentZ: number,
  deltaX: number,
  deltaZ: number,
  radius: number,
  map: Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders' | 'curvedCorner'>,
): { x: number; z: number } {
  const minXBound = -map.halfWidth + radius + 0.28;
  const maxXBound = map.halfWidth - radius - 0.28;
  const minZBound = -map.halfDepth + radius + 0.28;
  const maxZBound = map.halfDepth - radius - 0.28;

  const clampToFootprint = (px: number, pz: number): { x: number; z: number } => {
    let cx = Math.max(minXBound, Math.min(maxXBound, px));
    let cz = Math.max(minZBound, Math.min(maxZBound, pz));
    if (map.curvedCorner) {
      const { centerX, centerZ, radius: curveR, wallThickness } = map.curvedCorner;
      if (cx < centerX && cz < centerZ) {
        const maxR = Math.max(0.1, curveR - wallThickness - radius);
        const dx = cx - centerX;
        const dz = cz - centerZ;
        const dist = Math.hypot(dx, dz);
        if (dist > maxR && dist > 1e-6) {
          cx = centerX + (dx / dist) * maxR;
          cz = centerZ + (dz / dist) * maxR;
        }
      }
    }
    return { x: cx, z: cz };
  };

  const totalDist = Math.hypot(deltaX, deltaZ);
  const maxSubStep = Math.max(0.08, radius * 0.45);
  const steps = Math.max(1, Math.min(8, Math.ceil(totalDist / maxSubStep)));

  let x = currentX;
  let z = currentZ;
  let remX = deltaX / steps;
  let remZ = deltaZ / steps;

  for (let s = 0; s < steps; s++) {
    let stepX = remX;
    let stepZ = remZ;

    // Slide loop: up to 3 iterations handles concave 90-degree corners & curved NW glass cleanly
    for (let iter = 0; iter < 3; iter++) {
      const clamped = clampToFootprint(x + stepX, z + stepZ);
      let candX = clamped.x;
      let candZ = clamped.z;

      const hit = findDeepestCollision(candX, candZ, radius, map.colliders);
      if (!hit) {
        x = candX;
        z = candZ;
        break;
      }

      // Push out just clear of surface along normal
      const push = hit.overlap + 1e-4;
      const pushed = clampToFootprint(candX + hit.nx * push, candZ + hit.nz * push);
      x = pushed.x;
      z = pushed.z;

      // Remove inward normal component to compute pure tangential slide remainder
      const inwardDot = stepX * hit.nx + stepZ * hit.nz;
      if (inwardDot < 0) {
        stepX -= inwardDot * hit.nx;
        stepZ -= inwardDot * hit.nz;
        // Dampen tiny residual remainder so there is zero wall jitter
        if (Math.hypot(stepX, stepZ) < 1e-4) break;
      } else {
        break;
      }
    }

    // Final multi-collider depenetration pass for tight corner intersections
    for (let pass = 0; pass < 2; pass++) {
      let anyHit = false;
      for (let i = 0; i < map.colliders.length; i++) {
        const box = map.colliders[i];
        const closestX = Math.max(box.minX, Math.min(x, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
        const dx = x - closestX;
        const dz = z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius && distSq > 1e-10) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          x += (dx / dist) * overlap;
          z += (dz / dist) * overlap;
          anyHit = true;
        }
      }
      const clamped = clampToFootprint(x, z);
      x = clamped.x;
      z = clamped.z;
      if (!anyHit) break;
    }
  }

  return { x, z };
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
