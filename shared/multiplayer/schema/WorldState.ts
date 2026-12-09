import { Decoder, Encoder, schema, t, type SchemaType } from '@colyseus/schema';
import type { NetworkPlayerSnapshot } from '../../../src/kernel/types/world';
import type { ObjectBehaviorState, QuarterTurns, WorldObject } from '../../world/objects';
import { DEFAULT_OFFICE_ZONE_INSTANCE_ID } from '../../world/zone';
import type { RoomTransform, WorldEntity } from '../types/world';

// Group frequently changing fields in a component so both runtimes use the same patch layout.
export const TransformState = schema(
  {
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
    rotationY: t.float32().default(0),
    vx: t.float32().default(0),
    vy: t.float32().default(0),
    vz: t.float32().default(0),
    headYaw: t.float32().default(0),
    headPitch: t.float32().default(0),
    lookYaw: t.float32().default(0),
    lookPitch: t.float32().default(0),
    animation: t.string().default('idle'),
  },
  'TransformState',
);

const PetLoadout = schema(
  {
    petId: t.string().default(''),
    accessoryId: t.string().default(''),
    nickname: t.string().default(''),
    behavior: t.string().default('follow'),
  },
  'PetLoadout',
);

export const PlayerState = schema(
  {
    transform: TransformState,
    nickname: t.string().default(''),
    avatarPresetId: t.string().default(''),
    clothingColorId: t.string().default(''),
    sittingChairId: t.string().default(''),
    heldItem: t.string().default(''),
    workingStatus: t.string().default('available'),
    hasGlasses: t.boolean().default(false),
    hasHeadphones: t.boolean().default(false),
    isNpc: t.boolean().default(false),
    isMoving: t.boolean().default(false),
    zoneId: t.string().default(''),
    claimedDeskId: t.string().default(''),
    activeBadgeId: t.string().default(''),
    equippedPet: PetLoadout,
    walkPhase: t.float32().default(0),
    actionLabelVi: t.string().default(''),
    emote: t.string().default(''),
    emoteUntil: t.float64().default(0),
    epoch: t.string().default(''),
    sequence: t.number().default(0),
    speechId: t.string().default(''),
    speechText: t.string().default(''),
    speechUntil: t.float64().default(0),
  },
  'PlayerState',
);
export type PlayerState = SchemaType<typeof PlayerState>;

export const EntityState = schema(
  {
    transform: TransformState,
    kind: t.string().default(''),
    itemId: t.string().default(''),
    ownerId: t.string().default(''),
    quantity: t.uint16().default(0),
    durability: t.int32().default(-1),
    active: t.boolean().default(false),
    behavior: t.string().default(''),
    itemEnhancement: t.uint8().default(0),
    itemDefinitionVersion: t.uint16().default(0),
    itemInstance: t.string().default(''),
  },
  'EntityState',
);

export const WorldObjectState = schema(
  {
    id: t.string().default(''),
    definitionId: t.string().default(''),
    zoneInstanceId: t.string().default(DEFAULT_OFFICE_ZONE_INSTANCE_ID),
    itemId: t.string().default(''),
    ownerId: t.string().default(''),
    creatorId: t.string().default(''),
    x: t.float32().default(0),
    y: t.float32().default(0),
    z: t.float32().default(0),
    rotationY: t.float32().default(0),
    rotationQuarterTurns: t.uint8().default(0),
    scale: t.float32().default(1),
    itemEnhancement: t.uint8().default(0),
    itemDefinitionVersion: t.uint16().default(0),
    behaviorStateJson: t.string().default('{}'),
    revision: t.uint32().default(1),
    createdAt: t.float64().default(0),
    updatedAt: t.float64().default(0),
    protectedObject: t.boolean().default(false),
    placementSurface: t.string().default('floor'),
    wallSurfaceId: t.string().default(''),
    surfaceNormalX: t.float32().default(0),
    surfaceNormalY: t.float32().default(1),
    surfaceNormalZ: t.float32().default(0),
  },
  'WorldObjectState',
);
export type WorldObjectState = SchemaType<typeof WorldObjectState>;

export const BlockState = schema(
  {
    x: t.int16().default(0),
    y: t.int16().default(0),
    z: t.int16().default(0),
    material: t.string().default('oak'),
    rotation: t.uint8().default(0),
    active: t.boolean().default(false),
  },
  'BlockState',
);

export const ChunkState = schema({ revision: t.number().default(0), blocks: t.map(BlockState) }, 'ChunkState');

export const PropSlotState = schema(
  {
    item: t.string().default(''),
    ownerId: t.string().default(''),
  },
  'PropSlotState',
);

export const WorldState = schema(
  {
    zoneInstanceId: t.string().default(DEFAULT_OFFICE_ZONE_INSTANCE_ID),
    revision: t.number().default(0),
    time: t.float64().default(0),
    players: t.map(PlayerState),
    entities: t.map(EntityState),
    objects: t.map(WorldObjectState),
    chunks: t.map(ChunkState),
    slotRevision: t.number().default(0),
    slots: t.map(PropSlotState),
    npcEnabled: t.boolean().default(true),
  },
  'WorldState',
);
export type WorldState = SchemaType<typeof WorldState>;

export function writeTransform(target: SchemaType<typeof TransformState>, value: RoomTransform): void {
  Object.assign(target, {
    x: value.x,
    y: value.y,
    z: value.z,
    rotationY: value.rotationY,
    vx: value.vx ?? 0,
    vy: value.vy ?? 0,
    vz: value.vz ?? 0,
    headYaw: value.headYaw ?? 0,
    headPitch: value.headPitch ?? 0,
    lookYaw: value.lookYaw ?? value.rotationY,
    lookPitch: value.lookPitch ?? 0,
    animation: value.animation ?? 'idle',
  });
}

export function writePlayer(state: WorldState, player: NetworkPlayerSnapshot, epoch = '', sequence = 0): void {
  const entry = state.players.get(player.id) ?? new PlayerState();
  writeTransform(entry.transform, player);
  const pet = player.equippedPet;
  Object.assign(entry.equippedPet, {
    petId: pet?.petId ?? '',
    accessoryId: pet?.accessoryId ?? '',
    nickname: pet?.nickname ?? '',
    behavior: pet?.behavior ?? 'follow',
  });
  Object.assign(entry, {
    nickname: player.nickname,
    avatarPresetId: player.avatarPresetId,
    clothingColorId: player.clothingColorId,
    sittingChairId: player.sittingChairId ?? '',
    heldItem: player.heldItem ?? '',
    workingStatus: player.workingStatus ?? 'available',
    hasGlasses: player.hasGlasses ?? false,
    hasHeadphones: player.hasHeadphones ?? false,
    isNpc: player.isNpc ?? false,
    isMoving: player.isMoving ?? false,
    zoneId: player.zoneId ?? '',
    claimedDeskId: player.claimedDeskId ?? '',
    activeBadgeId: player.activeBadgeId ?? '',
    walkPhase: player.walkPhase ?? 0,
    actionLabelVi: player.actionLabelVi ?? '',
    emote: player.emote ?? '',
    emoteUntil: player.emoteUntil ?? 0,
    epoch,
    sequence,
    speechId: player.speechBubble?.id ?? '',
    speechText: player.speechBubble?.text ?? '',
    speechUntil: player.speechBubble?.expiresAt ?? 0,
  });
  if (!state.players.has(player.id)) state.players.set(player.id, entry);
}

export function writeEntity(state: WorldState, entity: WorldEntity): void {
  const entry = state.entities.get(entity.id) ?? new EntityState();
  writeTransform(entry.transform, entity);
  Object.assign(entry, {
    itemInstance: entity.instance ? JSON.stringify(entity.instance) : '',
    kind: entity.kind,
    itemId: entity.itemId ?? '',
    ownerId: entity.ownerId ?? '',
    itemDefinitionVersion:
      (entity.kind === 'item' || entity.kind === 'fixture') && Number.isInteger(entity.itemDefinitionVersion)
        ? Math.min(65535, Math.max(0, entity.itemDefinitionVersion!))
        : 0,
    itemEnhancement:
      entity.kind === 'item' && Number.isInteger(entity.itemEnhancement)
        ? Math.min(10, Math.max(0, entity.itemEnhancement!))
        : 0,
    quantity: entity.quantity ?? 0,
    durability: entity.durability ?? -1,
    active: entity.active ?? false,
    behavior: entity.behavior ?? '',
  });
  if (!state.entities.has(entity.id)) state.entities.set(entity.id, entry);
}

export function writeWorldObject(state: WorldState, obj: WorldObject): void {
  const entry = state.objects.get(obj.id) ?? new WorldObjectState();
  const isWall = obj.placementSurface === 'wall';
  const normal = isWall && obj.surfaceNormal ? obj.surfaceNormal : ([0, 1, 0] as const);
  Object.assign(entry, {
    id: obj.id,
    definitionId: obj.definitionId,
    zoneInstanceId: obj.zoneInstanceId || DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    itemId: obj.itemId,
    ownerId: obj.ownerId,
    creatorId: obj.creatorId,
    x: obj.x,
    y: obj.y,
    z: obj.z,
    rotationY: obj.rotationY,
    rotationQuarterTurns: obj.rotationQuarterTurns,
    scale: obj.scale,
    itemEnhancement: Number.isInteger(obj.itemEnhancement) ? Math.min(10, Math.max(0, obj.itemEnhancement!)) : 0,
    itemDefinitionVersion: Number.isInteger(obj.itemDefinitionVersion)
      ? Math.min(65535, Math.max(0, obj.itemDefinitionVersion!))
      : 0,
    behaviorStateJson: JSON.stringify(obj.behaviorState ?? {}),
    revision: Math.max(1, obj.revision),
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
    protectedObject: Boolean(obj.protected),
    placementSurface: isWall ? 'wall' : 'floor',
    wallSurfaceId: isWall ? (obj.wallSurfaceId ?? '') : '',
    surfaceNormalX: normal[0],
    surfaceNormalY: normal[1],
    surfaceNormalZ: normal[2],
  });
  if (!state.objects.has(obj.id)) state.objects.set(obj.id, entry);
}

export function readWorldObject(entry: WorldObjectState): WorldObject {
  let behaviorState: ObjectBehaviorState = {};
  if (entry.behaviorStateJson && entry.behaviorStateJson.length <= 2048) {
    try {
      const parsed: unknown = JSON.parse(entry.behaviorStateJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        behaviorState = parsed as ObjectBehaviorState;
      }
    } catch {
      behaviorState = {};
    }
  }
  const turns = (((entry.rotationQuarterTurns % 4) + 4) % 4) as QuarterTurns;
  const isWall = entry.placementSurface === 'wall';
  return {
    id: entry.id,
    definitionId: entry.definitionId,
    zoneInstanceId: entry.zoneInstanceId || DEFAULT_OFFICE_ZONE_INSTANCE_ID,
    itemId: entry.itemId,
    ownerId: entry.ownerId,
    creatorId: entry.creatorId,
    x: entry.x,
    y: entry.y,
    z: entry.z,
    rotationY: entry.rotationY,
    rotationQuarterTurns: turns,
    scale: entry.scale || 1,
    ...(isWall
      ? {
          placementSurface: 'wall' as const,
          ...(entry.wallSurfaceId ? { wallSurfaceId: entry.wallSurfaceId } : {}),
          surfaceNormal: [entry.surfaceNormalX, entry.surfaceNormalY, entry.surfaceNormalZ] as const,
        }
      : {}),
    itemEnhancement: entry.itemEnhancement || undefined,
    itemDefinitionVersion: entry.itemDefinitionVersion || undefined,
    behaviorState,
    revision: entry.revision || 1,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    ...(entry.protectedObject ? { protected: true } : {}),
  };
}

const FULL = 1;
const PATCH = 2;
const HEADER_BYTES = 5;

export function createWorldWriter() {
  const state = new WorldState();
  const encoder = new Encoder(state);
  let sequence = 0;

  function frame(full: boolean): Uint8Array<ArrayBuffer> {
    const offset = { offset: HEADER_BYTES };
    const bytes = (full ? encoder.encodeAll(offset) : encoder.encode(offset)).slice() as Uint8Array<ArrayBuffer>;
    bytes[0] = full ? FULL : PATCH;
    if (!full && bytes.length > HEADER_BYTES) sequence = (sequence + 1) >>> 0;
    new DataView(bytes.buffer, bytes.byteOffset, HEADER_BYTES).setUint32(1, sequence);
    return bytes;
  }

  return {
    state,
    changed: () => encoder.hasChanges,
    full: () => frame(true),
    patch: () => frame(false),
    discard: () => encoder.discardChanges(),
  };
}

export function createWorldReader() {
  let decoder: Decoder<WorldState> | undefined;
  let sequence = 0;

  return (bytes: Uint8Array) => {
    if (bytes.length < HEADER_BYTES) throw new Error('Invalid world frame.');
    const full = bytes[0] === FULL;
    const next = new DataView(bytes.buffer, bytes.byteOffset, HEADER_BYTES).getUint32(1);
    if (full) decoder = new Decoder(new WorldState());
    else if (bytes[0] !== PATCH || !decoder) throw new Error('An authoritative world snapshot is required.');
    else {
      const distance = (next - sequence) >>> 0;
      if (distance === 0 || distance > 0x7fffffff) return { state: decoder.state, full, ignored: true };
      if (distance !== 1) throw new Error('A world update is missing.');
    }
    decoder.decode(bytes, { offset: HEADER_BYTES });
    sequence = next;
    return { state: decoder.state, full, ignored: false };
  };
}
