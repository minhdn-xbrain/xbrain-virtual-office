import { z } from 'zod';
import { ROOM_PROTOCOL_VERSION } from '../protocol/version';

import {
  ITEM_BEHAVIOR_ID,
  MAX_ITEM_BEHAVIOR_VALUE,
  type ItemInstanceState,
} from '../../../src/kernel/types/itemBehavior';
import type { ZoneInstanceId } from '../../../src/kernel/types/zone';
import type { WorldObject } from '../../world/objects';

export const itemBehaviorValueSchema = z.union([
  z.boolean(),
  z.number().int().min(-65535).max(65535),
  z.string().max(MAX_ITEM_BEHAVIOR_VALUE),
]);
export const itemBehaviorIdSchema = z.string().regex(ITEM_BEHAVIOR_ID);
const coordinate = z.number().min(-10000).max(10000);
const velocity = z.number().min(-32).max(32);
const angle = z
  .number()
  .min(-Math.PI * 2)
  .max(Math.PI * 2);
const id = z.string().min(1).max(128);
const zoneIdSchema = z.string().min(1).max(128).optional();
const quarterTurnsSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const objectPositionSchema = z.object({
  x: coordinate,
  y: coordinate,
  z: coordinate,
});

export const transform = z.object({
  x: coordinate,
  y: coordinate,
  z: coordinate,
  rotationY: angle,
  vx: velocity.optional(),
  vy: velocity.optional(),
  vz: velocity.optional(),
  headYaw: angle.optional(),
  headPitch: angle.optional(),
  lookYaw: angle.optional(),
  lookPitch: angle.optional(),
  animation: z.enum(['idle', 'walk', 'run', 'sit', 'work', 'pickup']).optional(),
});
export type RoomTransform = z.infer<typeof transform>;

export const visualPacket = z.object({
  v: z.literal(ROOM_PROTOCOL_VERSION),
  epoch: z.string().max(80),
  sequence: z.number().int().positive(),
  streamSequence: z.number().int().positive(),
  at: z.number().int().positive(),
  transform,
});
export type VisualPacket = z.infer<typeof visualPacket>;

export const blockMaterial = z.enum(['oak', 'carpet', 'metal']);
export const blockPosition = z.object({
  x: z.number().int().min(-256).max(256),
  y: z.number().int().min(0).max(16),
  z: z.number().int().min(-256).max(256),
});

const itemInstanceHintSchema = z.object({
  assetId: z.string().min(1).max(180),
  expectedLevel: z.number().int().min(0).max(10),
});

export const worldAction = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('item-behavior'),
    zoneInstanceId: zoneIdSchema,
    instanceId: id,
    behaviorId: itemBehaviorIdSchema,
    expectedVersion: z.number().int().nonnegative(),
    input: itemBehaviorValueSchema.optional(),
  }),
  z.object({
    type: z.literal('drop'),
    zoneInstanceId: zoneIdSchema,
    itemId: id,
    instance: itemInstanceHintSchema.optional(),
  }),
  z.object({
    type: z.literal('pickup'),
    zoneInstanceId: zoneIdSchema,
    entityId: id,
  }),
  z.object({
    type: z.literal('place-block'),
    zoneInstanceId: zoneIdSchema,
    position: blockPosition,
    material: blockMaterial,
    rotation: z.number().int().min(0).max(3),
    active: z.boolean(),
  }),
  z.object({
    type: z.literal('edit-block'),
    zoneInstanceId: zoneIdSchema,
    position: blockPosition,
    rotation: z.number().int().min(0).max(3),
    active: z.boolean(),
  }),
  z.object({
    type: z.literal('remove-block'),
    zoneInstanceId: zoneIdSchema,
    position: blockPosition,
  }),
  z.object({
    type: z.literal('interact'),
    zoneInstanceId: zoneIdSchema,
    entityId: id,
    active: z.boolean(),
  }),
  z.object({
    type: z.literal('place-object'),
    zoneInstanceId: zoneIdSchema,
    definitionId: id,
    itemId: id.optional(),
    instance: itemInstanceHintSchema.optional(),
    position: objectPositionSchema,
    rotationQuarterTurns: quarterTurnsSchema,
    scale: z.number().min(0.5).max(2).optional(),
    placementSurface: z.enum(['floor', 'wall']).optional(),
    wallSurfaceId: id.optional(),
    surfaceNormal: z
      .tuple([z.number().min(-1).max(1), z.number().min(-1).max(1), z.number().min(-1).max(1)])
      .optional(),
  }),
  z.object({
    type: z.literal('move-object'),
    zoneInstanceId: zoneIdSchema,
    objectId: id,
    expectedRevision: z.number().int().positive(),
    position: objectPositionSchema,
    rotationQuarterTurns: quarterTurnsSchema.optional(),
    placementSurface: z.enum(['floor', 'wall']).optional(),
    wallSurfaceId: id.optional(),
    surfaceNormal: z
      .tuple([z.number().min(-1).max(1), z.number().min(-1).max(1), z.number().min(-1).max(1)])
      .optional(),
  }),
  z.object({
    type: z.literal('rotate-object'),
    zoneInstanceId: zoneIdSchema,
    objectId: id,
    expectedRevision: z.number().int().positive(),
    rotationQuarterTurns: quarterTurnsSchema,
  }),
  z.object({
    type: z.literal('remove-object'),
    zoneInstanceId: zoneIdSchema,
    objectId: id,
    expectedRevision: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('interact-object'),
    zoneInstanceId: zoneIdSchema,
    objectId: id,
    behaviorId: itemBehaviorIdSchema,
    expectedRevision: z.number().int().positive(),
    input: itemBehaviorValueSchema.optional(),
  }),
]);

export type WorldAction = z.infer<typeof worldAction>;
export type BlockPosition = z.infer<typeof blockPosition>;
export type WorldBlock = BlockPosition & {
  zoneInstanceId?: ZoneInstanceId;
  material: z.infer<typeof blockMaterial>;
  rotation: number;
  active: boolean;
};
export type WorldEntity = RoomTransform & {
  id: string;
  zoneInstanceId?: ZoneInstanceId;
  kind: 'item' | 'fixture' | 'pet' | 'furniture' | 'door' | 'moving';
  itemId?: string;
  instance?: ItemInstanceState;
  ownerId?: string;
  quantity?: number;
  itemEnhancement?: number;
  itemDefinitionVersion?: number;
  durability?: number;
  active?: boolean;
  behavior?: string;
};
export const CHUNK_SIZE = 32;
export const chunkKey = ({ x, z }: BlockPosition) => `${Math.floor(x / CHUNK_SIZE)}:${Math.floor(z / CHUNK_SIZE)}`;
export const blockKey = ({ x, y, z }: BlockPosition) => `${x}:${y}:${z}`;

export const officePropAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('place'), slotId: id }),
  z.object({ type: z.literal('take'), slotId: id }),
  z.object({ type: z.literal('coffee') }),
]);
export type OfficePropAction = z.infer<typeof officePropAction>;
export interface OfficePropSlot {
  slotId: string;
  currentItem: 'laptop' | 'coffee' | null;
  occupiedBy: string | null;
}

export interface WorldActionResult {
  ok: boolean;
  error?: string;
  inventoryChanged?: boolean;
  objectId?: string;
  objectRevision?: number;
}

export interface WorldProjectionSnapshot {
  zoneInstanceId: ZoneInstanceId;
  revision: number;
  chunks: Record<string, { revision: number; blocks: WorldBlock[] }>;
  entities: WorldEntity[];
  objects: WorldObject[];
  slots: Record<string, OfficePropSlot>;
}
