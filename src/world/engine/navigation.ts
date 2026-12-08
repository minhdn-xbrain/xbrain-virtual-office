import { PLAYER_RADIUS, circleIntersectsAABB, isOutsideCurvedCorner } from './movement';
import type { AABB, OfficeMapData } from '../types/worldTypes';
import type { ZoneId } from '../../kernel/types/zone';

export interface GridPoint {
  x: number;
  z: number;
}

export const NAV_CELL_SIZE = 0.5;
type NavigationMap = Pick<OfficeMapData, 'halfWidth' | 'halfDepth' | 'colliders' | 'curvedCorner'>;

export function isPointBlocked(x: number, z: number, radius: number, map: NavigationMap): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
  const minXBound = -map.halfWidth + radius + 0.28;
  const maxXBound = map.halfWidth - radius - 0.28;
  const minZBound = -map.halfDepth + radius + 0.28;
  const maxZBound = map.halfDepth - radius - 0.28;
  if (x < minXBound || x > maxXBound || z < minZBound || z > maxZBound) {
    return true;
  }
  if (isOutsideCurvedCorner(x, z, radius, map.curvedCorner)) {
    return true;
  }
  for (let i = 0; i < map.colliders.length; i += 1) {
    if (circleIntersectsAABB(x, z, radius, map.colliders[i])) {
      return true;
    }
  }
  return false;
}

interface GridMeta {
  cols: number;
  rows: number;
  originX: number;
  originZ: number;
  walkable: Uint8Array;
}

const gridCache = new WeakMap<NavigationMap, Map<number, GridMeta>>();

function buildNavGrid(map: NavigationMap, clearance: number): GridMeta {
  const variants = gridCache.get(map) ?? new Map<number, GridMeta>();
  const cached = variants.get(clearance);
  if (cached) return cached;

  const cols = Math.floor((map.halfWidth * 2) / NAV_CELL_SIZE);
  const rows = Math.floor((map.halfDepth * 2) / NAV_CELL_SIZE);
  const originX = -map.halfWidth;
  const originZ = -map.halfDepth;
  const walkable = new Uint8Array(cols * rows);

  for (let r = 0; r < rows; r += 1) {
    const wz = originZ + (r + 0.5) * NAV_CELL_SIZE;
    for (let c = 0; c < cols; c += 1) {
      const wx = originX + (c + 0.5) * NAV_CELL_SIZE;
      walkable[r * cols + c] = isPointBlocked(wx, wz, clearance, map) ? 0 : 1;
    }
  }

  const meta: GridMeta = { cols, rows, originX, originZ, walkable };
  variants.set(clearance, meta);
  gridCache.set(map, variants);
  return meta;
}

function worldToCell(x: number, z: number, meta: GridMeta): { c: number; r: number } {
  const c = Math.max(0, Math.min(meta.cols - 1, Math.floor((x - meta.originX) / NAV_CELL_SIZE)));
  const r = Math.max(0, Math.min(meta.rows - 1, Math.floor((z - meta.originZ) / NAV_CELL_SIZE)));
  return { c, r };
}

function cellToWorld(c: number, r: number, meta: GridMeta): GridPoint {
  return {
    x: meta.originX + (c + 0.5) * NAV_CELL_SIZE,
    z: meta.originZ + (r + 0.5) * NAV_CELL_SIZE,
  };
}

function findNearestWalkableCell(
  startC: number,
  startR: number,
  meta: GridMeta,
  maxRadius = 6,
): { c: number; r: number } | null {
  if (meta.walkable[startR * meta.cols + startC] === 1) {
    return { c: startC, r: startR };
  }
  for (let rad = 1; rad <= maxRadius; rad += 1) {
    let best: { c: number; r: number; distSq: number } | null = null;
    for (let dr = -rad; dr <= rad; dr += 1) {
      for (let dc = -rad; dc <= rad; dc += 1) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = startC + dc;
        const nr = startR + dr;
        if (nc < 0 || nc >= meta.cols || nr < 0 || nr >= meta.rows) continue;
        if (meta.walkable[nr * meta.cols + nc] === 1) {
          const distSq = dc * dc + dr * dr;
          if (!best || distSq < best.distSq) {
            best = { c: nc, r: nr, distSq };
          }
        }
      }
    }
    if (best) return { c: best.c, r: best.r };
  }
  return null;
}

export function hasWalkableLine(a: GridPoint, b: GridPoint, map: NavigationMap, clearance = PLAYER_RADIUS): boolean {
  const dist = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(2, Math.ceil(dist / 0.22));
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const px = a.x + (b.x - a.x) * t;
    const pz = a.z + (b.z - a.z) * t;
    if (isPointBlocked(px, pz, clearance, map)) {
      return false;
    }
  }
  return true;
}

function runAStarOnGrid(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  map: NavigationMap,
  meta: GridMeta,
  clearance: number,
): GridPoint[] {
  const startPt: GridPoint = { x: startX, z: startZ };
  const goalPt: GridPoint = { x: goalX, z: goalZ };

  // Fast path: direct collision-free line of sight
  if (!isPointBlocked(goalX, goalZ, clearance, map) && hasWalkableLine(startPt, goalPt, map, clearance)) {
    return [goalPt];
  }

  const rawStart = worldToCell(startX, startZ, meta);
  const rawGoal = worldToCell(goalX, goalZ, meta);

  const startCell = findNearestWalkableCell(rawStart.c, rawStart.r, meta, 5);
  const goalCell = findNearestWalkableCell(rawGoal.c, rawGoal.r, meta, 5);
  if (!startCell || !goalCell) return [];

  const total = meta.cols * meta.rows;
  const startIdx = startCell.r * meta.cols + startCell.c;
  const goalIdx = goalCell.r * meta.cols + goalCell.c;

  if (startIdx === goalIdx) {
    return [isPointBlocked(goalX, goalZ, clearance, map) ? cellToWorld(goalCell.c, goalCell.r, meta) : goalPt];
  }

  const gScore = new Float32Array(total);
  const fScore = new Float32Array(total);
  const cameFrom = new Int32Array(total);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  gScore.fill(Infinity);
  fScore.fill(Infinity);
  cameFrom.fill(-1);

  const openList: number[] = [startIdx];
  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(goalCell.c - startCell.c, goalCell.r - startCell.r);
  inOpen[startIdx] = 1;

  const DIRS: ReadonlyArray<readonly [number, number, number]> = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  let found = false;

  while (openList.length > 0) {
    let bestPos = 0;
    let current = openList[0];
    let bestF = fScore[current];
    for (let i = 1; i < openList.length; i += 1) {
      const idx = openList[i];
      if (fScore[idx] < bestF) {
        bestF = fScore[idx];
        current = idx;
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      found = true;
      break;
    }

    openList.splice(bestPos, 1);
    inOpen[current] = 0;
    closed[current] = 1;

    const cc = current % meta.cols;
    const cr = Math.floor(current / meta.cols);

    for (const [dc, dr, stepCost] of DIRS) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= meta.cols || nr < 0 || nr >= meta.rows) continue;
      const nIdx = nr * meta.cols + nc;
      if (closed[nIdx] === 1 || meta.walkable[nIdx] === 0) continue;

      if (dc !== 0 && dr !== 0) {
        if (meta.walkable[cr * meta.cols + nc] === 0 || meta.walkable[nr * meta.cols + cc] === 0) {
          continue;
        }
      }

      const tentativeG = gScore[current] + stepCost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(goalCell.c - nc, goalCell.r - nr);
        if (inOpen[nIdx] === 0) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  if (!found) return [];

  const rawPoints: GridPoint[] = [];
  let cursor = goalIdx;
  while (cursor !== -1 && cursor !== startIdx) {
    const c = cursor % meta.cols;
    const r = Math.floor(cursor / meta.cols);
    rawPoints.push(cellToWorld(c, r, meta));
    cursor = cameFrom[cursor];
  }
  rawPoints.reverse();

  if (rawPoints.length > 0 && !isPointBlocked(goalX, goalZ, clearance, map)) {
    rawPoints[rawPoints.length - 1] = goalPt;
  }

  const smoothed: GridPoint[] = [];
  let anchor: GridPoint = startPt;
  let i = 0;
  while (i < rawPoints.length) {
    let farthest = i;
    for (let j = rawPoints.length - 1; j > i; j -= 1) {
      if (hasWalkableLine(anchor, rawPoints[j], map, clearance)) {
        farthest = j;
        break;
      }
    }
    smoothed.push(rawPoints[farthest]);
    anchor = rawPoints[farthest];
    i = farthest + 1;
  }

  return smoothed;
}

/**
 * Deterministic A* pathfinder on a 0.5m office grid derived directly from OFFICE_MAP_DATA.colliders.
 * Prevents NPCs and click-to-approach routes from walking through walls, desks, or furniture.
 */
export function findWalkablePath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  map: NavigationMap,
  clearance = PLAYER_RADIUS,
): GridPoint[] {
  const startPt: GridPoint = { x: startX, z: startZ };
  const goalPt: GridPoint = { x: goalX, z: goalZ };
  if (!isPointBlocked(goalX, goalZ, clearance, map) && hasWalkableLine(startPt, goalPt, map, clearance)) {
    return [goalPt];
  }
  const meta = buildNavGrid(map, clearance);
  return runAStarOnGrid(startX, startZ, goalX, goalZ, map, meta, clearance);
}

export interface NavDirtyRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Incrementally maintained navigation grid that updates only cells intersecting dirty
 * spatial rectangles whenever dynamic world objects or blocks are placed, moved, or removed.
 */
export class IncrementalNavGrid {
  private readonly staticWalkable: Uint8Array;
  private readonly meta: GridMeta;
  private dynamicColliders: readonly AABB[] = [];
  private combinedMap: NavigationMap;
  public lastUpdatedCellCount = 0;

  constructor(
    private readonly baseMap: NavigationMap,
    private readonly clearance = PLAYER_RADIUS,
  ) {
    const baseMeta = buildNavGrid(baseMap, clearance);
    this.staticWalkable = new Uint8Array(baseMeta.walkable);
    this.meta = {
      cols: baseMeta.cols,
      rows: baseMeta.rows,
      originX: baseMeta.originX,
      originZ: baseMeta.originZ,
      walkable: new Uint8Array(baseMeta.walkable),
    };
    this.combinedMap = baseMap;
  }

  applyDirtyRegions(dirtyRects: readonly NavDirtyRect[], dynamicColliders: readonly AABB[]): number {
    this.dynamicColliders = dynamicColliders;
    this.combinedMap =
      dynamicColliders.length === 0
        ? this.baseMap
        : {
            ...this.baseMap,
            colliders: [...this.baseMap.colliders, ...dynamicColliders],
          };

    if (dirtyRects.length === 0) {
      this.lastUpdatedCellCount = 0;
      return 0;
    }

    const pad = this.clearance + NAV_CELL_SIZE;
    const touched = new Set<number>();
    const { cols, rows, originX, originZ, walkable } = this.meta;

    for (const rect of dirtyRects) {
      const minC = Math.max(0, Math.floor((rect.minX - pad - originX) / NAV_CELL_SIZE));
      const maxC = Math.min(cols - 1, Math.floor((rect.maxX + pad - originX) / NAV_CELL_SIZE));
      const minR = Math.max(0, Math.floor((rect.minZ - pad - originZ) / NAV_CELL_SIZE));
      const maxR = Math.min(rows - 1, Math.floor((rect.maxZ + pad - originZ) / NAV_CELL_SIZE));

      for (let r = minR; r <= maxR; r += 1) {
        const wz = originZ + (r + 0.5) * NAV_CELL_SIZE;
        for (let c = minC; c <= maxC; c += 1) {
          const idx = r * cols + c;
          if (touched.has(idx)) continue;
          touched.add(idx);

          if (this.staticWalkable[idx] === 0) {
            walkable[idx] = 0;
            continue;
          }

          const wx = originX + (c + 0.5) * NAV_CELL_SIZE;
          let blocked = false;
          for (let i = 0; i < dynamicColliders.length; i += 1) {
            if (circleIntersectsAABB(wx, wz, this.clearance, dynamicColliders[i])) {
              blocked = true;
              break;
            }
          }
          walkable[idx] = blocked ? 0 : 1;
        }
      }
    }

    this.lastUpdatedCellCount = touched.size;
    return touched.size;
  }

  isCellWalkableAt(x: number, z: number): boolean {
    const { c, r } = worldToCell(x, z, this.meta);
    return this.meta.walkable[r * this.meta.cols + c] === 1;
  }

  getTotalCellCount(): number {
    return this.meta.cols * this.meta.rows;
  }

  findPath(startX: number, startZ: number, goalX: number, goalZ: number): GridPoint[] {
    return runAStarOnGrid(startX, startZ, goalX, goalZ, this.combinedMap, this.meta, this.clearance);
  }
}

/**
 * Finds the nearest reachable collision-free standing point around a target character
 * (approximately 1.25m–1.6m away) for click-to-approach ("Đi tới gần").
 */
export function findSafeApproachPoint(
  targetX: number,
  targetZ: number,
  fromX: number,
  fromZ: number,
  map: OfficeMapData,
): GridPoint | null {
  const baseAngle = Math.atan2(fromZ - targetZ, fromX - targetX);
  const radii = [1.25, 1.55, 0.95, 1.9];
  const angleSteps = 12;

  let bestPoint: GridPoint | null = null;
  let bestDist = Infinity;

  for (const radius of radii) {
    for (let k = 0; k < angleSteps; k += 1) {
      const offset = (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * ((Math.PI * 2) / angleSteps);
      const angle = baseAngle + offset;
      const cx = targetX + Math.cos(angle) * radius;
      const cz = targetZ + Math.sin(angle) * radius;
      if (isPointBlocked(cx, cz, PLAYER_RADIUS, map)) continue;
      const d = Math.hypot(cx - fromX, cz - fromZ);
      if (d < bestDist) {
        bestDist = d;
        bestPoint = { x: cx, z: cz };
      }
    }
    if (bestPoint) return bestPoint;
  }

  return null;
}

export interface MapValidationReport {
  valid: boolean;
  issues: string[];
}

function aabbOverlapInterior(a: AABB, b: AABB, margin = 0.04): boolean {
  return a.minX + margin < b.maxX && a.maxX - margin > b.minX && a.minZ + margin < b.maxZ && a.maxZ - margin > b.minZ;
}

/**
 * Automated geometry and walkability validator for OFFICE_MAP_DATA.
 * Verifies bounds, non-overlapping furniture placement, valid zone anchors,
 * and clear inter-zone corridor connectivity.
 */
export function validateOfficeMapData(map: OfficeMapData): MapValidationReport {
  const issues: string[] = [];

  const checkInBounds = (label: string, x: number, z: number, margin = 0) => {
    if (x < -map.halfWidth || x > map.halfWidth || z < -map.halfDepth || z > map.halfDepth) {
      issues.push(`Out of bounds: ${label} (${x.toFixed(2)}, ${z.toFixed(2)})`);
      return;
    }
    if (isOutsideCurvedCorner(x, z, margin, map.curvedCorner)) {
      issues.push(`Outside curved corner: ${label} (${x.toFixed(2)}, ${z.toFixed(2)})`);
    }
  };

  checkInBounds('spawnPoint', map.spawnPoint.x, map.spawnPoint.z, PLAYER_RADIUS);
  if (isPointBlocked(map.spawnPoint.x, map.spawnPoint.z, PLAYER_RADIUS, map)) {
    issues.push(`Blocked spawnPoint (${map.spawnPoint.x.toFixed(2)}, ${map.spawnPoint.z.toFixed(2)})`);
  }

  for (const desk of map.desks) checkInBounds(desk.id, desk.x, desk.z, 0.05);
  for (const chair of map.chairs) checkInBounds(chair.id, chair.x, chair.z, 0.05);
  for (const prop of map.props) checkInBounds(prop.id, prop.x, prop.z, 0.02);
  for (const slot of map.snapSlots) checkInBounds(slot.slotId, slot.position.x, slot.position.z, 0.02);
  for (const lamp of map.deskLamps) checkInBounds(lamp.id, lamp.x, lamp.z, 0.02);
  for (const inter of map.interactables) checkInBounds(inter.id, inter.x, inter.z, 0.02);

  // Check all 6 zone navigation anchors are collision-free
  for (const anchor of map.zoneAnchors) {
    checkInBounds(`zoneAnchor-${anchor.zoneId}`, anchor.x, anchor.z, PLAYER_RADIUS);
    if (isPointBlocked(anchor.x, anchor.z, PLAYER_RADIUS, map)) {
      issues.push(`Blocked zone anchor: ${anchor.zoneId}`);
    }
  }

  // Check solid prop-vs-prop and prop-vs-desk overlaps
  const furnitureColliders = map.colliders.filter(
    (c) =>
      !c.id.startsWith('col-wall-') &&
      !c.id.startsWith('col-part-') &&
      !c.id.startsWith('col-slat-') &&
      !c.id.startsWith('col-col-'),
  );
  for (let i = 0; i < furnitureColliders.length; i += 1) {
    for (let j = i + 1; j < furnitureColliders.length; j += 1) {
      const a = furnitureColliders[i];
      const b = furnitureColliders[j];
      if (aabbOverlapInterior(a, b, 0.05)) {
        issues.push(`Overlapping furniture colliders: ${a.id} & ${b.id}`);
      }
    }
  }

  // Check every chair has at least one collision-free adjacent stand-up / approach point
  for (const chair of map.chairs) {
    const sinY = Math.sin(chair.facingYaw);
    const cosY = Math.cos(chair.facingYaw);
    const candidates = [
      { x: chair.x + sinY * chair.standOffset, z: chair.z + cosY * chair.standOffset },
      { x: chair.x - sinY * 0.82, z: chair.z - cosY * 0.82 },
      { x: chair.x + cosY * 0.85, z: chair.z - sinY * 0.85 },
      { x: chair.x - cosY * 0.85, z: chair.z + sinY * 0.85 },
      { x: chair.x + sinY * 0.85, z: chair.z + cosY * 0.85 },
      { x: chair.x - sinY * 1.05, z: chair.z - cosY * 1.05 },
    ];
    const hasFreeStand = candidates.some((pt) => !isPointBlocked(pt.x, pt.z, PLAYER_RADIUS, map));
    if (!hasFreeStand) {
      issues.push(`Chair has no safe stand-up position: ${chair.id}`);
    }
  }

  // Check corridor connectivity from A01 reception to all other zones A02..A06
  const anchorByZone = new Map<ZoneId, { x: number; z: number }>();
  for (const a of map.zoneAnchors) {
    anchorByZone.set(a.zoneId, { x: a.x, z: a.z });
  }
  const origin = anchorByZone.get('A01');
  if (origin) {
    for (const targetZone of ['A02', 'A03', 'A04', 'A05', 'A06'] as ZoneId[]) {
      const dest = anchorByZone.get(targetZone);
      if (!dest) {
        issues.push(`Missing zone anchor: ${targetZone}`);
        continue;
      }
      const path = findWalkablePath(origin.x, origin.z, dest.x, dest.z, map);
      if (path.length === 0) {
        issues.push(`No walkable corridor path from A01 to ${targetZone}`);
      }
    }

    // Verify all interactables are reachable from A01 via A*
    for (const inter of map.interactables) {
      const approach = findSafeApproachPoint(inter.x, inter.z, origin.x, origin.z, map);
      if (!approach) {
        issues.push(`No walkable approach around interactable: ${inter.id}`);
        continue;
      }
      const path = findWalkablePath(origin.x, origin.z, approach.x, approach.z, map);
      if (path.length === 0) {
        issues.push(`Unreachable interactable from A01: ${inter.id}`);
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}
