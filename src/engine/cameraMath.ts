import * as THREE from 'three';
import type { CameraMode, OfficeMapData } from '../types/game';

export const CAMERA_MODE_ORDER: readonly CameraMode[] = [
  'isometric',
  'thirdPerson',
  'firstPerson',
] as const;

export const CAMERA_MODE_LABELS_VI: Record<CameraMode, string> = {
  isometric: 'Góc nhìn: Isometric',
  thirdPerson: 'Góc nhìn: Thứ ba',
  firstPerson: 'Góc nhìn: Thứ nhất',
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
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

/**
 * Matches apparent vertical framing between an OrthographicCamera (zoom, viewportHeight)
 * and a PerspectiveCamera (distance, fovDeg) at the player target:
 *   orthoViewHeight = viewportHeight / orthoZoom
 *   perspViewHeight = 2 * distance * tan(fov / 2)
 */
export function computeMatchedPerspectiveDistance(
  orthoZoom: number,
  viewportHeight: number,
  fovDeg: number,
): number {
  const safeZoom = Math.max(1, orthoZoom);
  const viewHeight = viewportHeight / safeZoom;
  const halfFovRad = THREE.MathUtils.degToRad(fovDeg * 0.5);
  return viewHeight / (2 * Math.tan(halfFovRad));
}

/**
 * Inverse framing match: computes the OrthographicCamera zoom that produces
 * the same apparent vertical scale as a PerspectiveCamera at `distance`.
 */
export function computeMatchedOrthoZoom(
  perspectiveDistance: number,
  viewportHeight: number,
  fovDeg: number,
): number {
  const safeDist = Math.max(0.5, perspectiveDistance);
  const halfFovRad = THREE.MathUtils.degToRad(fovDeg * 0.5);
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

export interface CameraObstacleBox {
  id: string;
  box: THREE.Box3;
}

/**
 * Builds 3D solid obstacle bounding boxes from OfficeMapData for camera obstruction tests.
 * Automatically ignores the local player, remote players, floor rugs, mats, ceiling lights,
 * wall fans, and chairs so only real architectural walls and large solid furniture block the camera.
 */
export function buildCameraObstacleBoxes(map: OfficeMapData): CameraObstacleBox[] {
  const obstacles: CameraObstacleBox[] = [];

  for (const wall of map.walls) {
    const hw = wall.width / 2;
    const hd = wall.depth / 2;
    obstacles.push({
      id: wall.id,
      box: new THREE.Box3(
        new THREE.Vector3(wall.x - hw, 0, wall.z - hd),
        new THREE.Vector3(wall.x + hw, wall.height, wall.z + hd),
      ),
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
        box: new THREE.Box3(
          new THREE.Vector3(Math.min(x0, x1) - pad, 0, Math.min(z0, z1) - pad),
          new THREE.Vector3(Math.max(x0, x1) + pad, 3.0, Math.max(z0, z1) + pad),
        ),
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
        box: new THREE.Box3(
          new THREE.Vector3(prop.x - hw, 0, prop.z - hd),
          new THREE.Vector3(prop.x + hw, h, prop.z + hd),
        ),
      });
    }
  }

  return obstacles;
}

const _ray = new THREE.Ray();
const _hitPoint = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);

/**
 * Multi-ray camera collision resolver (center ray + 4 sphere-offset rays).
 * Casts rays from the player target toward the desired camera position against
 * solid 3D environment boxes, returning a safe distance that prevents wall clipping.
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
  _dir.set(desiredX - targetX, desiredY - targetY, desiredZ - targetZ);
  const fullDistance = _dir.length();
  if (fullDistance <= 1e-4) {
    return { distance: minDistance, obstructed: false };
  }
  _dir.divideScalar(fullDistance);

  // Build orthogonal probe offsets around the camera ray to mimic a small sphere cast
  _right.crossVectors(_dir, _worldUp);
  if (_right.lengthSq() < 1e-6) {
    _right.set(1, 0, 0);
  } else {
    _right.normalize();
  }
  _up.crossVectors(_right, _dir).normalize();

  const offsets: ReadonlyArray<[number, number]> = [
    [0, 0],
    [probeRadius, 0],
    [-probeRadius, 0],
    [0, probeRadius],
    [0, -probeRadius],
  ];

  let closestHitDist = fullDistance;
  let obstructed = false;

  for (let o = 0; o < offsets.length; o++) {
    const [ox, oy] = offsets[o];
    _origin.set(
      targetX + _right.x * ox + _up.x * oy,
      targetY + _right.y * ox + _up.y * oy,
      targetZ + _right.z * ox + _up.z * oy,
    );
    _ray.set(_origin, _dir);

    for (let i = 0; i < obstacles.length; i++) {
      const hit = _ray.intersectBox(obstacles[i].box, _hitPoint);
      if (hit) {
        const hitDist = _origin.distanceTo(_hitPoint);
        if (hitDist > 0.05 && hitDist < closestHitDist) {
          closestHitDist = hitDist;
          obstructed = true;
        }
      }
    }
  }

  if (!obstructed) {
    return { distance: fullDistance, obstructed: false };
  }

  const safeDist = Math.max(minDistance, closestHitDist - safePadding);
  return { distance: Math.min(fullDistance, safeDist), obstructed: true };
}
