import type { CatalogRevision } from '../../src/kernel/types/catalogManagement';
import type { ItemDefinition } from '../../src/kernel/types/inventoryAsset';
import type { ItemBehaviorValue } from '../../src/kernel/types/itemBehavior';
import type { VoxelBaseModelId } from '../../src/kernel/types/voxel';
import type { ZoneInstanceId } from '../../src/kernel/types/zone';
import { ITEM_CATALOG, getItemDefinition } from '../../src/modules/inventory/domain/itemCatalog';
import type { BlockPosition } from '../multiplayer/types/world';

export type QuarterTurns = 0 | 1 | 2 | 3;

export type ObjectCategory = 'furniture' | 'decor' | 'plant' | 'lighting' | 'electronics' | 'seasonal' | 'interactive';

export interface ObjectDimensions {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
}

export interface ObjectPlacementConfig {
  readonly placeable: boolean;
  readonly movable: boolean;
  readonly rotatable: boolean;
  readonly removable: boolean;
  readonly snapToGrid: boolean;
  readonly gridSize: number;
  readonly allowedQuarterTurns: readonly QuarterTurns[];
  readonly minScale: number;
  readonly maxScale: number;
  readonly maxPerZone?: number;
  readonly maxPerPlayer?: number;
}

export interface ObjectCollisionConfig {
  readonly solid: boolean;
  readonly blocksMovement: boolean;
  readonly blocksPlacement: boolean;
  readonly margin: number;
}

export interface ObjectInteractionConfig {
  readonly interactive: boolean;
  readonly radius: number;
  readonly behaviorIds: readonly string[];
}

export interface ObjectPermissionConfig {
  readonly place: 'employee' | 'admin';
  readonly modify: 'owner-or-admin' | 'admin';
  readonly remove: 'owner-or-admin' | 'admin';
  readonly interact: 'public' | 'owner-or-admin';
}

/**
 * Immutable gameplay, placement, collision, and interaction definition for a placeable world prefab.
 * Intentionally excludes commerce pricing and Three.js rendering details.
 */
export interface ObjectDefinition {
  readonly id: string;
  readonly itemId: string;
  readonly assetId: VoxelBaseModelId;
  readonly nameVi: string;
  readonly category: ObjectCategory;
  readonly dimensions: ObjectDimensions;
  readonly pedestalHeight: number;
  readonly placement: ObjectPlacementConfig;
  readonly collision: ObjectCollisionConfig;
  readonly interaction: ObjectInteractionConfig;
  readonly permissions: ObjectPermissionConfig;
}

export type ObjectBehaviorState = Record<string, ItemBehaviorValue>;

/**
 * Concrete placed runtime world instance scoped to a single ZoneInstance.
 */
export interface WorldObject {
  readonly id: string;
  readonly definitionId: string;
  readonly zoneInstanceId: ZoneInstanceId;
  readonly itemId: string;
  readonly itemAssetId?: string;
  readonly itemEnhancement?: number;
  readonly itemDefinitionVersion?: number;
  readonly ownerId: string;
  readonly creatorId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationY: number;
  readonly rotationQuarterTurns: QuarterTurns;
  readonly scale: number;
  readonly behaviorState: ObjectBehaviorState;
  readonly revision: number;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly protected?: boolean;
}

export interface ObjectAABB {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const VOXEL_BLOCK_SIZE = 0.125;

export function normalizeQuarterTurns(turns: number): QuarterTurns {
  const n = ((Math.round(turns) % 4) + 4) % 4;
  return n as QuarterTurns;
}

export function quarterTurnsToRadians(turns: QuarterTurns): number {
  return (turns * Math.PI) / 2;
}

export function snapPositionToGrid(
  pos: { x: number; y: number; z: number },
  gridSize = 0.5,
): { x: number; y: number; z: number } {
  const step = gridSize > 0 ? gridSize : 0.5;
  const quantize = (value: number) => Math.round(Math.round(value / step) * step * 1000) / 1000;
  return {
    x: quantize(pos.x),
    y: Math.max(0, Math.round(pos.y * 1000) / 1000),
    z: quantize(pos.z),
  };
}

export function computeObjectAABB(
  id: string,
  def: ObjectDefinition,
  pos: { x: number; y: number; z: number },
  rotationQuarterTurns: QuarterTurns,
  scale = 1,
): ObjectAABB {
  const rotated = rotationQuarterTurns === 1 || rotationQuarterTurns === 3;
  const rawW = (rotated ? def.dimensions.depth : def.dimensions.width) * scale;
  const rawD = (rotated ? def.dimensions.width : def.dimensions.depth) * scale;
  const halfW = rawW / 2 + def.collision.margin;
  const halfD = rawD / 2 + def.collision.margin;
  const height = def.dimensions.height * scale;
  return {
    id,
    minX: pos.x - halfW,
    maxX: pos.x + halfW,
    minY: pos.y,
    maxY: pos.y + height,
    minZ: pos.z - halfD,
    maxZ: pos.z + halfD,
  };
}

export function computeBlockAABB(block: BlockPosition): ObjectAABB {
  const half = VOXEL_BLOCK_SIZE / 2;
  const cx = block.x * VOXEL_BLOCK_SIZE;
  const cz = block.z * VOXEL_BLOCK_SIZE;
  return {
    id: `block:${block.x}:${block.y}:${block.z}`,
    minX: cx - half,
    maxX: cx + half,
    minY: block.y * VOXEL_BLOCK_SIZE,
    maxY: (block.y + 1) * VOXEL_BLOCK_SIZE,
    minZ: cz - half,
    maxZ: cz + half,
  };
}

interface ModelSpatialProfile {
  category: ObjectCategory;
  dimensions: ObjectDimensions;
  pedestalHeight: number;
}

const MODEL_SPATIAL_PROFILE: Partial<Record<VoxelBaseModelId, ModelSpatialProfile>> = {
  plant_cactus: { category: 'plant', dimensions: { width: 0.44, height: 0.9, depth: 0.44 }, pedestalHeight: 0.56 },
  plant_bonsai: { category: 'plant', dimensions: { width: 0.46, height: 0.9, depth: 0.44 }, pedestalHeight: 0.56 },
  plant_monstera: { category: 'plant', dimensions: { width: 0.46, height: 0.92, depth: 0.46 }, pedestalHeight: 0.56 },
  living_plant: { category: 'plant', dimensions: { width: 0.44, height: 0.88, depth: 0.44 }, pedestalHeight: 0.56 },
  lamp_modern: { category: 'lighting', dimensions: { width: 0.44, height: 0.92, depth: 0.44 }, pedestalHeight: 0.56 },
  lamp_retro: { category: 'lighting', dimensions: { width: 0.44, height: 0.94, depth: 0.44 }, pedestalHeight: 0.56 },
  mini_fan: { category: 'electronics', dimensions: { width: 0.44, height: 0.9, depth: 0.44 }, pedestalHeight: 0.56 },
  digital_clock: {
    category: 'electronics',
    dimensions: { width: 0.44, height: 0.78, depth: 0.42 },
    pedestalHeight: 0.56,
  },
  aquarium: { category: 'electronics', dimensions: { width: 0.48, height: 0.88, depth: 0.44 }, pedestalHeight: 0.56 },
  desk_radio: { category: 'electronics', dimensions: { width: 0.44, height: 0.86, depth: 0.42 }, pedestalHeight: 0.56 },
  mini_speaker: {
    category: 'electronics',
    dimensions: { width: 0.44, height: 0.78, depth: 0.42 },
    pedestalHeight: 0.56,
  },
  figure_robot: { category: 'decor', dimensions: { width: 0.44, height: 0.94, depth: 0.44 }, pedestalHeight: 0.56 },
  figure_cat: { category: 'decor', dimensions: { width: 0.44, height: 0.88, depth: 0.44 }, pedestalHeight: 0.56 },
  mug_artisan: { category: 'decor', dimensions: { width: 0.42, height: 0.76, depth: 0.42 }, pedestalHeight: 0.56 },
  book_stack: { category: 'decor', dimensions: { width: 0.44, height: 0.74, depth: 0.42 }, pedestalHeight: 0.56 },
  photo_frame: { category: 'decor', dimensions: { width: 0.44, height: 0.82, depth: 0.42 }, pedestalHeight: 0.56 },
  globe: { category: 'decor', dimensions: { width: 0.44, height: 0.86, depth: 0.44 }, pedestalHeight: 0.56 },
  gift_box: { category: 'decor', dimensions: { width: 0.44, height: 0.82, depth: 0.44 }, pedestalHeight: 0.56 },
  seasonal_lantern: {
    category: 'seasonal',
    dimensions: { width: 0.44, height: 0.9, depth: 0.44 },
    pedestalHeight: 0.5,
  },
  seasonal_tree: { category: 'seasonal', dimensions: { width: 0.48, height: 0.96, depth: 0.48 }, pedestalHeight: 0.32 },
  seasonal_banner: {
    category: 'seasonal',
    dimensions: { width: 0.46, height: 0.88, depth: 0.42 },
    pedestalHeight: 0.45,
  },
};

export function objectDefinitionIdForItem(itemId: string): string {
  return itemId.startsWith('obj:') ? itemId : `obj:${itemId}`;
}

export function itemIdFromObjectDefinitionId(definitionId: string): string {
  return definitionId.startsWith('obj:') ? definitionId.slice(4) : definitionId;
}

export function isPlaceableItemDefinition(item: ItemDefinition | undefined): item is ItemDefinition {
  if (!item) return false;
  if (!item.capabilities.place) return false;
  if (item.category === 'pets' || item.category === 'pet_accessory' || item.category === 'avatar_style') return false;
  if (item.category === 'material' || item.category === 'gift') return false;
  return Boolean(MODEL_SPATIAL_PROFILE[item.baseModel]);
}

function buildObjectDefinitionFromItem(item: ItemDefinition | undefined): ObjectDefinition | undefined {
  if (!isPlaceableItemDefinition(item)) return undefined;
  const profile = MODEL_SPATIAL_PROFILE[item.baseModel]!;
  const behaviorIds = (item.behaviors ?? []).map((b) => b.id);
  const interactive = behaviorIds.length > 0;
  return {
    id: objectDefinitionIdForItem(item.id),
    itemId: item.id,
    assetId: item.baseModel,
    nameVi: item.nameVi,
    category: interactive ? 'interactive' : profile.category,
    dimensions: profile.dimensions,
    pedestalHeight: profile.pedestalHeight,
    placement: {
      placeable: true,
      movable: true,
      rotatable: true,
      removable: true,
      snapToGrid: true,
      gridSize: 0.5,
      allowedQuarterTurns: [0, 1, 2, 3],
      minScale: 0.75,
      maxScale: 1.5,
      maxPerZone: 40,
      maxPerPlayer: 12,
    },
    collision: {
      solid: true,
      blocksMovement: true,
      blocksPlacement: true,
      margin: 0.02,
    },
    interaction: {
      interactive,
      radius: 2.2,
      behaviorIds,
    },
    permissions: {
      place: 'employee',
      modify: 'owner-or-admin',
      remove: 'owner-or-admin',
      interact: 'public',
    },
  };
}

const DEFAULT_DEFINITIONS_BY_ID = new Map<string, ObjectDefinition>();
const DEFAULT_DEFINITIONS_BY_ITEM = new Map<string, ObjectDefinition>();

for (const catalogItem of ITEM_CATALOG) {
  const itemDef = getItemDefinition(catalogItem.id);
  const objDef = buildObjectDefinitionFromItem(itemDef);
  if (objDef) {
    DEFAULT_DEFINITIONS_BY_ID.set(objDef.id, objDef);
    DEFAULT_DEFINITIONS_BY_ITEM.set(objDef.itemId, objDef);
  }
}

export function getObjectDefinitionByItemId(
  itemId: string,
  revisions?: readonly CatalogRevision[],
  definitionVersion?: number,
): ObjectDefinition | undefined {
  if (!revisions?.length && definitionVersion === undefined) {
    return DEFAULT_DEFINITIONS_BY_ITEM.get(itemId);
  }
  const item = getItemDefinition(itemId, revisions, definitionVersion);
  return buildObjectDefinitionFromItem(item);
}

export function getObjectDefinitionById(
  definitionId: string,
  revisions?: readonly CatalogRevision[],
  definitionVersion?: number,
): ObjectDefinition | undefined {
  const normalized = objectDefinitionIdForItem(definitionId);
  if (!revisions?.length && definitionVersion === undefined) {
    return DEFAULT_DEFINITIONS_BY_ID.get(normalized);
  }
  return getObjectDefinitionByItemId(itemIdFromObjectDefinitionId(normalized), revisions, definitionVersion);
}

export function listPlaceableObjectDefinitions(revisions?: readonly CatalogRevision[]): readonly ObjectDefinition[] {
  if (!revisions?.length) return [...DEFAULT_DEFINITIONS_BY_ID.values()];
  const result = new Map<string, ObjectDefinition>(DEFAULT_DEFINITIONS_BY_ID);
  for (const rev of revisions) {
    const item = getItemDefinition(rev.itemId, revisions);
    const def = buildObjectDefinitionFromItem(item);
    if (def) result.set(def.id, def);
  }
  return [...result.values()];
}

export function initialObjectBehaviorState(
  itemId: string,
  revisions?: readonly CatalogRevision[],
  definitionVersion?: number,
): ObjectBehaviorState {
  const item = getItemDefinition(itemId, revisions, definitionVersion);
  const state: ObjectBehaviorState = {};
  for (const behavior of item?.behaviors ?? []) {
    state[behavior.id] = behavior.initialState;
  }
  return state;
}

export function isWorldObject(value: unknown): value is WorldObject {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    obj.id.length > 0 &&
    typeof obj.definitionId === 'string' &&
    typeof obj.zoneInstanceId === 'string' &&
    typeof obj.itemId === 'string' &&
    typeof obj.ownerId === 'string' &&
    typeof obj.creatorId === 'string' &&
    typeof obj.x === 'number' &&
    Number.isFinite(obj.x) &&
    typeof obj.y === 'number' &&
    Number.isFinite(obj.y) &&
    typeof obj.z === 'number' &&
    Number.isFinite(obj.z) &&
    typeof obj.rotationY === 'number' &&
    Number.isFinite(obj.rotationY) &&
    typeof obj.rotationQuarterTurns === 'number' &&
    typeof obj.scale === 'number' &&
    Number.isFinite(obj.scale) &&
    typeof obj.revision === 'number' &&
    Number.isInteger(obj.revision) &&
    obj.revision >= 1 &&
    typeof obj.createdAt === 'number' &&
    typeof obj.updatedAt === 'number' &&
    typeof obj.behaviorState === 'object' &&
    obj.behaviorState !== null &&
    !Array.isArray(obj.behaviorState)
  );
}
