import type { CameraMode, OfficeMapData } from '../types/worldTypes';

const DEG_TO_RAD = Math.PI / 180;

export const CAMERA_MODE_ORDER: readonly CameraMode[] = ['isometric', 'thirdPerson', 'firstPerson'] as const;

export const CAMERA_MODE_LABELS_VI: Record<CameraMode, string> = {
  isometric: 'Góc nhìn: Isometric',
  thirdPerson: 'Góc nhìn: Thứ ba',
  firstPerson: 'Góc nhìn: Thứ nhất',
};

export const CAMERA_MODE_SHORT_LABELS_VI: Record<CameraMode, string> = {
  isometric: 'Toàn cảnh',
  thirdPerson: 'Thứ ba',
  firstPerson: 'Thứ nhất',
};

export const CAMERA_MODE_DESCRIPTIONS_VI: Record<CameraMode, string> = {
  isometric: 'Góc nhìn Isometric bao quát văn phòng',
  thirdPerson: 'Góc nhìn thứ ba theo sau nhân vật',
  firstPerson: 'Góc nhìn thứ nhất trực diện',
};

export const ISO_ELEVATION_RAD = Math.atan2(25.1, Math.hypot(18, 18)); // ~44.6 deg (within 35-45 deg)
export const ISO_ORBIT_RADIUS = Math.hypot(22, 30, 22); // ~43.22m for clean 32m x 24m clearance

export const THIRD_PERSON_FOV = 52;
export const FIRST_PERSON_FOV = 66;
export const THIRD_PERSON_MIN_DIST = 3.0;
export const THIRD_PERSON_MAX_DIST = 9.0;
export const THIRD_PERSON_DEFAULT_DIST = 5.4;

export const THIRD_PERSON_MIN_PITCH = 0.22; // ~12.6 deg above horizon
export const THIRD_PERSON_MAX_PITCH = 0.96; // ~55 deg overhead limit
export const FIRST_PERSON_MIN_PITCH = -0.68; // ~-39 deg down
export const FIRST_PERSON_MAX_PITCH = 0.68; // ~+39 deg up

export const CAMERA_TRANSITION_DURATION_S = 0.38; // 380ms (within 300-450ms spec)
export const CAMERA_COLLISION_PADDING = 0.28;
export const CAMERA_COLLISION_MIN_DIST = 0.75;
export const CAMERA_PROBE_RADIUS = 0.2;

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface Aabb3 {
  min: Vec3Like;
  max: Vec3Like;
}

export interface CameraObstacleBox {
  id: string;
  box: Aabb3;
}

export function getNextCameraMode(current: CameraMode): CameraMode {
  const idx = CAMERA_MODE_ORDER.indexOf(current);
  return CAMERA_MODE_ORDER[(idx + 1) % CAMERA_MODE_ORDER.length];
}

export function clampCameraPitch(pitch: number, mode: CameraMode): number {
  if (mode === 'firstPerson') {
    return Math.max(FIRST_PERSON_MIN_PITCH, Math.min(FIRST_PERSON_MAX_PITCH, pitch));
  }
  if (mode === 'thirdPerson') {
    return Math.max(THIRD_PERSON_MIN_PITCH, Math.min(THIRD_PERSON_MAX_PITCH, pitch));
  }
  return ISO_ELEVATION_RAD;
}

export function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Matches apparent vertical framing between an OrthographicCamera (zoom, viewportHeight)
 * and a PerspectiveCamera (distance, fovDeg) at the player target:
 *   orthoViewHeight = viewportHeight / orthoZoom
 *   perspViewHeight = 2 * distance * tan(fov / 2)
 */
export function computeMatchedPerspectiveDistance(orthoZoom: number, viewportHeight: number, fovDeg: number): number {
  const safeZoom = Math.max(1, orthoZoom);
  const viewHeight = viewportHeight / safeZoom;
  const halfFovRad = fovDeg * 0.5 * DEG_TO_RAD;
  return viewHeight / (2 * Math.tan(halfFovRad));
}

/**
 * Inverse framing match: computes the OrthographicCamera zoom that produces
 * the same apparent vertical scale as a PerspectiveCamera at `distance`.
 */
export function computeMatchedOrthoZoom(perspectiveDistance: number, viewportHeight: number, fovDeg: number): number {
  const safeDist = Math.max(0.5, perspectiveDistance);
  const halfFovRad = fovDeg * 0.5 * DEG_TO_RAD;
  const viewHeight = 2 * safeDist * Math.tan(halfFovRad);
  return viewportHeight / Math.max(0.1, viewHeight);
}

/**
 * Computes normalized horizontal forward and right basis vectors on XZ
 * from an arbitrary camera world-space forward direction.
 */
export function projectCameraBasisToXZ(
  camForwardX: number,
  camForwardZ: number,
): { forwardX: number; forwardZ: number; rightX: number; rightZ: number } {
  const len = Math.hypot(camForwardX, camForwardZ);
  const forwardX = len > 1e-6 ? camForwardX / len : -Math.SQRT1_2;
  const forwardZ = len > 1e-6 ? camForwardZ / len : -Math.SQRT1_2;
  // Right = normalize(forward x up), where up = (0, 1, 0)
  const rightX = -forwardZ;
  const rightZ = forwardX;
  return { forwardX, forwardZ, rightX, rightZ };
}

/**
 * Pure zero-dependency slab-method ray vs AABB intersection.
 * Returns the nearest non-negative distance along the unit ray, or null if no hit.
 */
export function intersectRayAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: Aabb3,
): number | null {
  const invX = dx !== 0 ? 1 / dx : Infinity;
  let tmin: number;
  let tmax: number;
  if (invX >= 0) {
    tmin = (box.min.x - ox) * invX;
    tmax = (box.max.x - ox) * invX;
  } else {
    tmin = (box.max.x - ox) * invX;
    tmax = (box.min.x - ox) * invX;
  }

  const invY = dy !== 0 ? 1 / dy : Infinity;
  let tymin: number;
  let tymax: number;
  if (invY >= 0) {
    tymin = (box.min.y - oy) * invY;
    tymax = (box.max.y - oy) * invY;
  } else {
    tymin = (box.max.y - oy) * invY;
    tymax = (box.min.y - oy) * invY;
  }

  if (tmin > tymax || tymin > tmax) return null;
  if (tymin > tmin || Number.isNaN(tmin)) tmin = tymin;
  if (tymax < tmax || Number.isNaN(tmax)) tmax = tymax;

  const invZ = dz !== 0 ? 1 / dz : Infinity;
  let tzmin: number;
  let tzmax: number;
  if (invZ >= 0) {
    tzmin = (box.min.z - oz) * invZ;
    tzmax = (box.max.z - oz) * invZ;
  } else {
    tzmin = (box.max.z - oz) * invZ;
    tzmax = (box.min.z - oz) * invZ;
  }

  if (tmin > tzmax || tzmin > tmax) return null;
  if (tzmin > tmin || Number.isNaN(tmin)) tmin = tzmin;
  if (tzmax < tmax || Number.isNaN(tmax)) tmax = tzmax;

  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : tmax;
}

/**
 * Builds 3D solid obstacle bounding boxes from OfficeMapData for camera obstruction tests.
 * Pure framework-free TypeScript (Cloudflare Worker / Durable Object compatible).
 */
export function buildCameraObstacleBoxes(map: OfficeMapData): CameraObstacleBox[] {
  const obstacles: CameraObstacleBox[] = [];

  for (const wall of map.walls) {
    const hw = wall.width / 2;
    const hd = wall.depth / 2;
    obstacles.push({
      id: wall.id,
      box: {
        min: { x: wall.x - hw, y: 0, z: wall.z - hd },
        max: { x: wall.x + hw, y: wall.height, z: wall.z + hd },
      },
    });
  }

  if (map.curvedCorner) {
    const { centerX, centerZ, radius, wallThickness, segments } = map.curvedCorner;
    for (let i = 0; i < segments; i++) {
      const t0 = (i / segments) * (Math.PI / 2);
      const t1 = ((i + 1) / segments) * (Math.PI / 2);
      const x0 = centerX - radius * Math.cos(t0);
      const z0 = centerZ - radius * Math.sin(t0);
      const x1 = centerX - radius * Math.cos(t1);
      const z1 = centerZ - radius * Math.sin(t1);
      const pad = wallThickness * 0.5;
      obstacles.push({
        id: `curved-nw-${i}`,
        box: {
          min: { x: Math.min(x0, x1) - pad, y: 0, z: Math.min(z0, z1) - pad },
          max: { x: Math.max(x0, x1) + pad, y: 3.0, z: Math.max(z0, z1) + pad },
        },
      });
    }
  }

  for (const prop of map.props) {
    if (!prop.collidable) continue;
    // Only large solid architectural furniture should pull the camera in (skip small plants)
    if (
      prop.kind === 'fridge' ||
      prop.kind === 'bookshelf' ||
      prop.kind === 'marble-cabinet' ||
      prop.kind === 'pantry-counter'
    ) {
      const hw = (prop.width ?? 0.8) / 2;
      const hd = (prop.depth ?? 0.8) / 2;
      const h = prop.height ?? (prop.kind === 'pantry-counter' ? 1.0 : 2.1);
      obstacles.push({
        id: prop.id,
        box: {
          min: { x: prop.x - hw, y: 0, z: prop.z - hd },
          max: { x: prop.x + hw, y: h, z: prop.z + hd },
        },
      });
    }
  }

  return obstacles;
}

const PROBE_OFFSETS_X = [0, 1, -1, 0, 0] as const;
const PROBE_OFFSETS_Y = [0, 0, 0, 1, -1] as const;

/**
 * Multi-ray camera collision resolver (center ray + 4 sphere-offset rays).
 * Pure zero-allocation math safe to run at 60Hz and inside Cloudflare Workers.
 */
export function resolveThirdPersonCameraDistance(
  targetX: number,
  targetY: number,
  targetZ: number,
  desiredX: number,
  desiredY: number,
  desiredZ: number,
  obstacles: readonly CameraObstacleBox[],
  safePadding = CAMERA_COLLISION_PADDING,
  minDistance = CAMERA_COLLISION_MIN_DIST,
  probeRadius = CAMERA_PROBE_RADIUS,
): { distance: number; obstructed: boolean } {
  const rawDx = desiredX - targetX;
  const rawDy = desiredY - targetY;
  const rawDz = desiredZ - targetZ;
  const fullDistance = Math.hypot(rawDx, rawDy, rawDz);
  if (fullDistance <= 1e-4) {
    return { distance: minDistance, obstructed: false };
  }
  const dx = rawDx / fullDistance;
  const dy = rawDy / fullDistance;
  const dz = rawDz / fullDistance;

  // right = normalize(dir x worldUp(0,1,0)) = normalize(-dz, 0, dx)
  let rx = -dz;
  let ry = 0;
  let rz = dx;
  const rLenSq = rx * rx + rz * rz;
  if (rLenSq < 1e-6) {
    rx = 1;
    ry = 0;
    rz = 0;
  } else {
    const invR = 1 / Math.sqrt(rLenSq);
    rx *= invR;
    rz *= invR;
  }

  // up = normalize(right x dir)
  let ux = ry * dz - rz * dy;
  let uy = rz * dx - rx * dz;
  let uz = rx * dy - ry * dx;
  const uLen = Math.hypot(ux, uy, uz);
  if (uLen > 1e-6) {
    ux /= uLen;
    uy /= uLen;
    uz /= uLen;
  }

  let closestHitDist = fullDistance;
  let obstructed = false;

  for (let o = 0; o < 5; o++) {
    const ox = PROBE_OFFSETS_X[o] * probeRadius;
    const oy = PROBE_OFFSETS_Y[o] * probeRadius;
    const rayOx = targetX + rx * ox + ux * oy;
    const rayOy = targetY + ry * ox + uy * oy;
    const rayOz = targetZ + rz * ox + uz * oy;

    for (let i = 0; i < obstacles.length; i++) {
      const hitDist = intersectRayAabb(rayOx, rayOy, rayOz, dx, dy, dz, obstacles[i].box);
      if (hitDist !== null && hitDist > 0.05 && hitDist < closestHitDist) {
        closestHitDist = hitDist;
        obstructed = true;
      }
    }
  }

  if (!obstructed) {
    return { distance: fullDistance, obstructed: false };
  }

  const safeDist = Math.max(minDistance, closestHitDist - safePadding);
  return { distance: Math.min(fullDistance, safeDist), obstructed: true };
}
