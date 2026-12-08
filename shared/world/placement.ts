import type { SessionUser } from '../../src/kernel/types/identity';
import type { ZoneDefinition } from '../../src/kernel/types/zone';
import type { AABB } from '../../src/world/types/worldTypes';
import type { BlockPosition, WorldBlock } from '../multiplayer/types/world';
import {
  computeBlockAABB,
  computeObjectAABB,
  type ObjectAABB,
  type ObjectDefinition,
  type QuarterTurns,
  type WorldObject,
} from './objects';
import { evaluateBlockPermission, evaluateObjectPermission } from './permissions';
import {
  findBuildableRegionForFootprint,
  isFootprintInProtectedRegion,
  isFootprintWithinZoneBounds,
  isWithinZoneBounds,
} from './zone';

export type PlacementErrorCode =
  | 'WORLD_FORBIDDEN'
  | 'OBJECT_PROTECTED'
  | 'INVALID_TRANSFORM'
  | 'OUT_OF_BOUNDS'
  | 'PROTECTED_REGION'
  | 'OUTSIDE_BUILDABLE_REGION'
  | 'OUT_OF_REACH'
  | 'COLLISION_STATIC'
  | 'COLLISION_CHAIR'
  | 'COLLISION_OBJECT'
  | 'COLLISION_BLOCK'
  | 'ZONE_OBJECT_LIMIT'
  | 'PLAYER_OBJECT_LIMIT';

export type PlacementValidationResult =
  | { readonly ok: true; readonly aabb: ObjectAABB; readonly regionId: string }
  | { readonly ok: false; readonly code: PlacementErrorCode; readonly reasonVi: string };

export interface ChairClearancePoint {
  readonly id: string;
  readonly x: number;
  readonly z: number;
}

export interface PlacementValidationInput {
  readonly mode: 'place' | 'move' | 'rotate';
  readonly actor: SessionUser | null;
  readonly actorPosition: { readonly x: number; readonly z: number };
  readonly zone: ZoneDefinition;
  readonly definition: ObjectDefinition;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly rotationQuarterTurns: QuarterTurns;
  readonly scale: number;
  readonly existingObjects: readonly WorldObject[];
  readonly existingBlocks: readonly WorldBlock[];
  readonly staticColliders: readonly AABB[];
  readonly chairs?: readonly ChairClearancePoint[];
  readonly ignoreObjectId?: string;
  readonly targetObject?: Pick<WorldObject, 'ownerId' | 'protected'>;
  readonly reachSlack?: number;
  readonly resolveDefinition: (definitionId: string, version?: number) => ObjectDefinition | undefined;
}

function rectsOverlap(
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
  eps = 1e-4,
): boolean {
  return a.minX < b.maxX - eps && a.maxX > b.minX + eps && a.minZ < b.maxZ - eps && a.maxZ > b.minZ + eps;
}

function aabb3DOverlap(a: ObjectAABB, b: ObjectAABB, eps = 1e-4): boolean {
  return (
    a.minX < b.maxX - eps &&
    a.maxX > b.minX + eps &&
    a.minY < b.maxY - eps &&
    a.maxY > b.minY + eps &&
    a.minZ < b.maxZ - eps &&
    a.maxZ > b.minZ + eps
  );
}

/**
 * Deterministic placement validator shared by client BuildPlacementOverlay preview
 * and authoritative server WorldCommandService.
 */
export function validateWorldObjectPlacement(input: PlacementValidationInput): PlacementValidationResult {
  const {
    mode,
    actor,
    actorPosition,
    zone,
    definition,
    position,
    rotationQuarterTurns,
    scale,
    existingObjects,
    existingBlocks,
    staticColliders,
    chairs,
    ignoreObjectId,
    targetObject,
    reachSlack = 0,
    resolveDefinition,
  } = input;

  // 1. Permission check
  const perm = evaluateObjectPermission(actor, mode, {
    zone,
    object: targetObject,
    definition,
  });
  if (!perm.allowed) {
    return {
      ok: false,
      code: perm.errorCode ?? 'WORLD_FORBIDDEN',
      reasonVi: perm.reasonVi ?? 'Bạn không có quyền thực hiện thao tác xây dựng này.',
    };
  }

  // 2. Transform & scale validation
  if (
    !Number.isFinite(position.x) ||
    !Number.isFinite(position.y) ||
    !Number.isFinite(position.z) ||
    !Number.isFinite(scale) ||
    position.y < 0 ||
    position.y > 0.05 ||
    scale < definition.placement.minScale ||
    scale > definition.placement.maxScale ||
    !definition.placement.allowedQuarterTurns.includes(rotationQuarterTurns)
  ) {
    return {
      ok: false,
      code: 'INVALID_TRANSFORM',
      reasonVi: 'Vị trí, góc xoay hoặc tỷ lệ vật thể không hợp lệ.',
    };
  }

  const aabb = computeObjectAABB(ignoreObjectId ?? 'candidate', definition, position, rotationQuarterTurns, scale);

  // 3. Finite zone bounds
  if (!isFootprintWithinZoneBounds(aabb, aabb.minY, aabb.maxY, zone.bounds)) {
    return {
      ok: false,
      code: 'OUT_OF_BOUNDS',
      reasonVi: 'Vị trí nằm ngoài ranh giới văn phòng.',
    };
  }

  // 4. Protected static regions (corridors, doorways, entrance)
  if (isFootprintInProtectedRegion(aabb, zone)) {
    return {
      ok: false,
      code: 'PROTECTED_REGION',
      reasonVi: 'Không thể đặt vật thể trên hành lang hoặc cửa ra vào được bảo vệ.',
    };
  }

  // 5. Explicitly bounded buildable regions
  const region = findBuildableRegionForFootprint(aabb, zone, 'object');
  if (!region) {
    return {
      ok: false,
      code: 'OUTSIDE_BUILDABLE_REGION',
      reasonVi: 'Hãy đặt vật thể bên trong các khu vực xây dựng được đánh dấu.',
    };
  }

  // 6. Reach distance from actor
  const maxReach = zone.rules.maxPlacementDistance + reachSlack;
  if (Math.hypot(position.x - actorPosition.x, position.z - actorPosition.z) > maxReach) {
    return {
      ok: false,
      code: 'OUT_OF_REACH',
      reasonVi: 'Vị trí đặt quá xa nhân vật. Hãy di chuyển lại gần hơn.',
    };
  }

  // 7. Static map colliders (walls, desks, office furniture)
  for (const col of staticColliders) {
    if (rectsOverlap(aabb, col)) {
      return {
        ok: false,
        code: 'COLLISION_STATIC',
        reasonVi: 'Vị trí bị vướng tường, bàn làm việc hoặc nội thất cố định.',
      };
    }
  }

  // 8. Chair clearance
  if (chairs) {
    const chairHalf = 0.42;
    for (const chair of chairs) {
      if (
        rectsOverlap(aabb, {
          minX: chair.x - chairHalf,
          maxX: chair.x + chairHalf,
          minZ: chair.z - chairHalf,
          maxZ: chair.z + chairHalf,
        })
      ) {
        return {
          ok: false,
          code: 'COLLISION_CHAIR',
          reasonVi: 'Vị trí quá sát ghế ngồi. Hãy giữ khoảng trống xung quanh ghế.',
        };
      }
    }
  }

  // 9. Overlap with existing placed WorldObjects
  for (const existing of existingObjects) {
    if (existing.id === ignoreObjectId) continue;
    const otherDef = resolveDefinition(existing.definitionId, existing.itemDefinitionVersion);
    if (otherDef && !otherDef.collision.blocksPlacement) continue;
    const otherBox = otherDef
      ? computeObjectAABB(existing.id, otherDef, existing, existing.rotationQuarterTurns, existing.scale)
      : {
          id: existing.id,
          minX: existing.x - 0.24,
          maxX: existing.x + 0.24,
          minY: existing.y,
          maxY: existing.y + 0.85,
          minZ: existing.z - 0.24,
          maxZ: existing.z + 0.24,
        };
    if (aabb3DOverlap(aabb, otherBox)) {
      return {
        ok: false,
        code: 'COLLISION_OBJECT',
        reasonVi: 'Vị trí đã có vật thể khác chiếm chỗ.',
      };
    }
  }

  // 10. Overlap with existing WorldBlocks
  for (const block of existingBlocks) {
    const blockBox = computeBlockAABB(block);
    if (aabb3DOverlap(aabb, blockBox)) {
      return {
        ok: false,
        code: 'COLLISION_BLOCK',
        reasonVi: 'Vị trí bị vướng khối voxel.',
      };
    }
  }

  // 11. Quotas (checked only when adding a new object)
  if (mode === 'place') {
    if (existingObjects.length >= zone.rules.maxObjects) {
      return {
        ok: false,
        code: 'ZONE_OBJECT_LIMIT',
        reasonVi: 'Khu vực đã đạt giới hạn vật thể đặt.',
      };
    }
    const playerObjects = actor ? existingObjects.filter((obj) => obj.ownerId === actor.id) : [];
    if (playerObjects.length >= zone.rules.maxObjectsPerPlayer) {
      return {
        ok: false,
        code: 'PLAYER_OBJECT_LIMIT',
        reasonVi: 'Bạn đã đạt giới hạn số vật thể cá nhân trong khu vực này.',
      };
    }
    if (definition.placement.maxPerZone !== undefined) {
      const sameDefInZone = existingObjects.filter((obj) => obj.definitionId === definition.id).length;
      if (sameDefInZone >= definition.placement.maxPerZone) {
        return {
          ok: false,
          code: 'ZONE_OBJECT_LIMIT',
          reasonVi: 'Loại vật thể này đã đạt giới hạn trong văn phòng.',
        };
      }
    }
    if (definition.placement.maxPerPlayer !== undefined && actor) {
      const sameDefByPlayer = playerObjects.filter((obj) => obj.definitionId === definition.id).length;
      if (sameDefByPlayer >= definition.placement.maxPerPlayer) {
        return {
          ok: false,
          code: 'PLAYER_OBJECT_LIMIT',
          reasonVi: 'Bạn đã đạt giới hạn đặt loại vật thể này.',
        };
      }
    }
  }

  return { ok: true, aabb, regionId: region.id };
}

export function validateWorldBlockOperation(input: {
  readonly mode: 'place' | 'edit' | 'remove';
  readonly actor: SessionUser | null;
  readonly actorPosition: { readonly x: number; readonly z: number };
  readonly zone: ZoneDefinition;
  readonly position: BlockPosition;
  readonly voxelSize: number;
  readonly existingBlock: WorldBlock | undefined;
  readonly totalBlockCount: number;
  readonly existingObjects?: readonly WorldObject[];
  readonly resolveDefinition?: (definitionId: string, version?: number) => ObjectDefinition | undefined;
}): { ok: true } | { ok: false; error: string } {
  const perm = evaluateBlockPermission(input.actor, input.zone);
  if (!perm.allowed) return { ok: false, error: perm.errorCode ?? 'WORLD_FORBIDDEN' };

  const x = input.position.x * input.voxelSize;
  const y = input.position.y * input.voxelSize;
  const z = input.position.z * input.voxelSize;

  if (
    !isWithinZoneBounds({ x, y, z }, input.zone.bounds) ||
    y > 1.5 ||
    Math.hypot(x - input.actorPosition.x, z - input.actorPosition.z) > input.zone.rules.maxInteractDistance + 0.2
  ) {
    return { ok: false, error: 'OUT_OF_REACH' };
  }

  if (input.mode === 'place') {
    if (input.existingBlock || input.totalBlockCount >= input.zone.rules.maxBlocks) {
      return { ok: false, error: 'BLOCK_UNAVAILABLE' };
    }
    if (input.existingObjects && input.resolveDefinition) {
      const blockBox = computeBlockAABB(input.position);
      for (const obj of input.existingObjects) {
        const def = input.resolveDefinition(obj.definitionId, obj.itemDefinitionVersion);
        if (!def) continue;
        if (aabb3DOverlap(blockBox, computeObjectAABB(obj.id, def, obj, obj.rotationQuarterTurns, obj.scale))) {
          return { ok: false, error: 'COLLISION_OBJECT' };
        }
      }
    }
    return { ok: true };
  }

  if (!input.existingBlock) return { ok: false, error: 'BLOCK_UNAVAILABLE' };
  return { ok: true };
}
