import { blockKey, type WorldBlock } from '../../../shared/multiplayer/types/world';
import {
  computeBlockAABB,
  computeObjectAABB,
  getObjectDefinitionById,
  type WorldObject,
} from '../../../shared/world/objects';
import { OFFICE_MAP_DATA, OFFICE_MEETING_DOOR } from '../map/officeMapData';
import type { AABB, OfficeMapData } from '../types/worldTypes';
import { PLAYER_RADIUS } from './movement';
import { IncrementalNavGrid, type GridPoint } from './navigation';
import { officeMapWithDoor, petMapWithDoor } from './officeDoors';
import { useWorldProjection } from '../store/useWorldProjection';

export interface DirtyRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface DynamicColliderSyncResult {
  readonly changed: boolean;
  readonly revision: number;
  readonly dirtyRects: readonly DirtyRect[];
  readonly colliders: readonly AABB[];
}

function sameAABB(a: AABB, b: AABB): boolean {
  return (
    Math.abs(a.minX - b.minX) < 1e-4 &&
    Math.abs(a.maxX - b.maxX) < 1e-4 &&
    Math.abs(a.minZ - b.minZ) < 1e-4 &&
    Math.abs(a.maxZ - b.maxZ) < 1e-4
  );
}

export function buildDynamicColliders(
  objects: readonly WorldObject[],
  blocks: readonly WorldBlock[],
): Map<string, AABB> {
  const next = new Map<string, AABB>();

  for (const obj of objects) {
    const def = getObjectDefinitionById(obj.definitionId, undefined, obj.itemDefinitionVersion);
    if (def && !def.collision.solid) continue;
    // Elevated wall-mounted decor sits above walkway clearance and should not block floor navigation.
    if (obj.placementSurface === 'wall' && obj.y >= 1.0) continue;
    const box = def
      ? computeObjectAABB(
          obj.id,
          def,
          obj,
          obj.rotationQuarterTurns,
          obj.scale,
          obj.placementSurface ?? 'floor',
          obj.surfaceNormal,
        )
      : {
          id: obj.id,
          minX: obj.x - 0.25,
          maxX: obj.x + 0.25,
          minY: obj.y,
          maxY: obj.y + 0.8,
          minZ: obj.z - 0.25,
          maxZ: obj.z + 0.25,
        };
    const key = `dyn-obj-${obj.id}`;
    next.set(key, {
      id: key,
      minX: box.minX,
      maxX: box.maxX,
      minZ: box.minZ,
      maxZ: box.maxZ,
      label: obj.definitionId,
    });
  }

  for (const block of blocks) {
    if (block.y < 1) continue;
    const box = computeBlockAABB(block);
    const key = `dyn-blk-${blockKey(block)}`;
    next.set(key, {
      id: key,
      minX: box.minX,
      maxX: box.maxX,
      minZ: box.minZ,
      maxZ: box.maxZ,
      label: 'voxel-block',
    });
  }

  return next;
}

/**
 * Spatial dynamic collider index that diffs placed WorldObjects and WorldBlocks
 * and emits minimal dirty AABB rectangles for incremental navigation grid updates.
 */
export class DynamicColliderIndex {
  private entries = new Map<string, AABB>();
  private snapshot: readonly AABB[] = [];
  private revision = 0;

  sync(objects: readonly WorldObject[], blocks: readonly WorldBlock[]): DynamicColliderSyncResult {
    const next = buildDynamicColliders(objects, blocks);
    const dirtyRects: DirtyRect[] = [];

    for (const [key, prevBox] of this.entries) {
      const nextBox = next.get(key);
      if (!nextBox) {
        dirtyRects.push({ minX: prevBox.minX, maxX: prevBox.maxX, minZ: prevBox.minZ, maxZ: prevBox.maxZ });
      } else if (!sameAABB(prevBox, nextBox)) {
        dirtyRects.push({ minX: prevBox.minX, maxX: prevBox.maxX, minZ: prevBox.minZ, maxZ: prevBox.maxZ });
        dirtyRects.push({ minX: nextBox.minX, maxX: nextBox.maxX, minZ: nextBox.minZ, maxZ: nextBox.maxZ });
      }
    }

    for (const [key, nextBox] of next) {
      if (!this.entries.has(key)) {
        dirtyRects.push({ minX: nextBox.minX, maxX: nextBox.maxX, minZ: nextBox.minZ, maxZ: nextBox.maxZ });
      }
    }

    if (dirtyRects.length === 0) {
      return {
        changed: false,
        revision: this.revision,
        dirtyRects: [],
        colliders: this.snapshot,
      };
    }

    this.entries = next;
    this.snapshot = [...next.values()];
    this.revision += 1;

    return {
      changed: true,
      revision: this.revision,
      dirtyRects,
      colliders: this.snapshot,
    };
  }

  getColliders(): readonly AABB[] {
    return this.snapshot;
  }

  getRevision(): number {
    return this.revision;
  }

  clear(): void {
    this.entries.clear();
    this.snapshot = [];
    this.revision += 1;
  }
}

export const worldDynamicColliderIndex = new DynamicColliderIndex();

let lastWorldRef: ReturnType<typeof useWorldProjection.getState>['replicatedWorld'] | null = null;
let lastSyncResult: DynamicColliderSyncResult = {
  changed: false,
  revision: 0,
  dirtyRects: [],
  colliders: [],
};
let cachedDoorClosed: boolean | null = null;
let cachedRevision = -1;
let cachedActiveMap: OfficeMapData = OFFICE_MAP_DATA;
let cachedPetMap: { doorClosed: boolean; colliders: readonly AABB[]; map: OfficeMapData } | undefined;

const dirtyListeners = new Set<(result: DynamicColliderSyncResult) => void>();

export function subscribeDynamicColliders(listener: (result: DynamicColliderSyncResult) => void): () => void {
  dirtyListeners.add(listener);
  return () => dirtyListeners.delete(listener);
}

let navGridDoorOpen: IncrementalNavGrid | null = null;
let navGridDoorClosed: IncrementalNavGrid | null = null;

function ensureNavGrid(doorClosed: boolean): IncrementalNavGrid {
  if (doorClosed) {
    if (!navGridDoorClosed) {
      navGridDoorClosed = new IncrementalNavGrid(officeMapWithDoor(true), PLAYER_RADIUS);
      const current = worldDynamicColliderIndex.getColliders();
      if (current.length > 0) {
        navGridDoorClosed.applyDirtyRegions(
          current.map((c) => ({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ })),
          current,
        );
      }
    }
    return navGridDoorClosed;
  }
  if (!navGridDoorOpen) {
    navGridDoorOpen = new IncrementalNavGrid(OFFICE_MAP_DATA, PLAYER_RADIUS);
    const current = worldDynamicColliderIndex.getColliders();
    if (current.length > 0) {
      navGridDoorOpen.applyDirtyRegions(
        current.map((c) => ({ minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ })),
        current,
      );
    }
  }
  return navGridDoorOpen;
}

export function syncDynamicCollidersFromProjection(): DynamicColliderSyncResult {
  const replicatedWorld = useWorldProjection.getState().replicatedWorld;
  if (replicatedWorld === lastWorldRef) return lastSyncResult;
  lastWorldRef = replicatedWorld;

  const blocks: WorldBlock[] = [];
  for (const chunk of Object.values(replicatedWorld.chunks)) {
    for (const block of chunk.blocks) blocks.push(block);
  }

  const res = worldDynamicColliderIndex.sync(replicatedWorld.objects, blocks);
  lastSyncResult = res;
  if (res.changed) {
    if (navGridDoorOpen) navGridDoorOpen.applyDirtyRegions(res.dirtyRects, res.colliders);
    if (navGridDoorClosed) navGridDoorClosed.applyDirtyRegions(res.dirtyRects, res.colliders);
    for (const listener of dirtyListeners) listener(res);
  }
  return res;
}

export function isMeetingDoorClosedInProjection(): boolean {
  return useWorldProjection
    .getState()
    .replicatedWorld.entities.some((entity) => entity.id === OFFICE_MEETING_DOOR.id && entity.active === false);
}

/**
 * Returns the live office map including static architecture, meeting door state,
 * and dynamic colliders from placed WorldObjects & WorldBlocks.
 */
export function getActiveOfficeMap(doorClosed = isMeetingDoorClosedInProjection()): OfficeMapData {
  syncDynamicCollidersFromProjection();
  const rev = worldDynamicColliderIndex.getRevision();
  if (cachedDoorClosed === doorClosed && cachedRevision === rev) {
    return cachedActiveMap;
  }

  const dynamic = worldDynamicColliderIndex.getColliders();
  cachedDoorClosed = doorClosed;
  cachedRevision = rev;
  cachedActiveMap = officeMapWithDoor(doorClosed, dynamic);
  return cachedActiveMap;
}

export function isCachedActiveOfficeMap(map: OfficeMapData): boolean {
  return map === cachedActiveMap && cachedDoorClosed !== null;
}

export function getActivePetMap(doorClosed = isMeetingDoorClosedInProjection()): OfficeMapData {
  const { colliders } = syncDynamicCollidersFromProjection();
  if (cachedPetMap?.doorClosed !== doorClosed || cachedPetMap.colliders !== colliders) {
    cachedPetMap = { doorClosed, colliders, map: petMapWithDoor(doorClosed, colliders) };
  }
  return cachedPetMap.map;
}

export function findActiveOfficePath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  doorClosed = isMeetingDoorClosedInProjection(),
): GridPoint[] {
  syncDynamicCollidersFromProjection();
  return ensureNavGrid(doorClosed).findPath(startX, startZ, goalX, goalZ);
}
