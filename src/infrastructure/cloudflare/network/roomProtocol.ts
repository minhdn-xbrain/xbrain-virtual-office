import { z } from 'zod';

export const PRIMARY_OFFICE_ROOM_ID = 'office' as const;
export type SupportedRoomId = typeof PRIMARY_OFFICE_ROOM_ID;

export const ROOM_PROTOCOL_VERSION = 1 as const;
export const DEFAULT_MOVEMENT_HZ = 1;
export const MAX_MOVEMENT_HZ = 2;
export const ROOM_HEARTBEAT_MS = 35_000;
export const ROOM_MESSAGE_BYTES = 4_096;

const version = z.literal(ROOM_PROTOCOL_VERSION);
const id = z.string().min(1).max(128);
const avatarId = z.string().regex(/^[a-z0-9_-]{1,32}$/);
const transform = z.object({ x: z.number(), y: z.number(), z: z.number(), rotationY: z.number() });
const emote = z.enum(['wave', 'happy', 'clap', 'thumbsup']);
const channel = z.enum(['proximity', 'meeting:A03']);
const status = z.enum(['available', 'focus', 'meeting', 'coffee']);
const profile = z.object({
  avatarPresetId: avatarId, clothingColorId: avatarId, hasGlasses: z.boolean(),
  hasHeadphones: z.boolean(), workingStatus: status, heldItem: z.enum(['laptop', 'coffee']).nullable(),
}).partial();
const pet = z.object({
  petId: id, accessoryId: id.nullable().optional(), nickname: z.string().max(18).optional(),
  behavior: z.enum(['follow', 'rest']),
});
const snapshotPlayer = transform.extend({
  ...profile.shape,
  id, nickname: z.string().max(24), avatarPresetId: avatarId, clothingColorId: avatarId,
  sittingChairId: id.nullable(), emote: emote.nullable(),
  isMoving: z.boolean().optional(), zoneId: z.enum(['A01', 'A02', 'A03', 'A04', 'A05', 'A06']).nullish(),
  claimedDeskId: id.nullish(), activeBadgeId: id.nullish(), equippedPet: pet.nullish(),
});
const chat = z.object({
  id, senderId: id, senderName: z.string().max(24), text: z.string().max(140), timestamp: z.number(),
  channel, senderX: z.number(), senderZ: z.number(),
});
const slot = id.nullable();
export const deskLayoutSchema = z.object({
  deskId: id, ownerId: id, ownerName: z.string().max(24), version: z.number(), updatedAt: z.number(),
  slots: z.object({
    slot_01: slot, slot_02: slot, slot_03: slot, slot_04: slot,
    slot_05: slot, slot_06: slot, slot_07: slot, slot_08: slot,
  }),
});
const gift = z.object({
  id, fromPlayerId: id, fromPlayerName: z.string().max(24), toPlayerId: id, toPlayerName: z.string().max(24),
  itemId: id, itemNameVi: z.string(), createdAt: z.number(),
});
const community = z.object({
  weekKey: z.string(), titleVi: z.string(), currentCount: z.number(), targetCount: z.number(),
  bonusOc: z.number(), claimedByPlayer: z.boolean(),
});

export const clientMessage = z.discriminatedUnion('type', [
  z.object({ v: version, type: z.literal('JOIN_ROOM'), profile }),
  z.object({ v: version, type: z.literal('PLAYER_TRANSFORM'), transform }),
  z.object({ v: version, type: z.literal('CHAT_MESSAGE'), text: z.string().max(500), channel }),
  z.object({ v: version, type: z.literal('REQUEST_SIT'), chairId: id, requestId: id }),
  z.object({ v: version, type: z.literal('RELEASE_CHAIR'), chairId: id }),
  z.object({ v: version, type: z.literal('TRIGGER_EMOTE'), emote }),
  z.object({ v: version, type: z.literal('UPDATE_PROFILE'), profile }),
  z.object({ v: version, type: z.literal('UPDATE_OFFICE_METADATA') }),
  z.object({ v: version, type: z.literal('DESK_LAYOUT_UPDATE'), deskId: id }),
  z.object({ v: version, type: z.literal('PING') }),
]);

export const serverMessage = z.discriminatedUnion('type', [
  z.object({
    v: version, type: z.literal('ROOM_SNAPSHOT'), roomId: z.literal(PRIMARY_OFFICE_ROOM_ID),
    players: z.array(snapshotPlayer), playerId: id, occupiedChairs: z.record(id, id), onlineCount: z.number().int().nonnegative(),
  }),
  z.object({ v: version, type: z.literal('PLAYER_JOINED'), player: snapshotPlayer }),
  z.object({ v: version, type: z.literal('PLAYER_LEFT'), playerId: id }),
  z.object({ v: version, type: z.literal('PLAYER_TRANSFORM'), playerId: id, transform, isMoving: z.boolean(), zoneId: snapshotPlayer.shape.zoneId }),
  z.object({ v: version, type: z.literal('PLAYER_UPDATED'), player: snapshotPlayer }),
  z.object({ v: version, type: z.literal('ONLINE_COUNT'), count: z.number().int().nonnegative() }),
  z.object({ v: version, type: z.literal('CHAT_MESSAGE'), message: chat }),
  z.object({ v: version, type: z.literal('CHAIR_OCCUPANCY_UPDATED'), occupiedChairs: z.record(id, id) }),
  z.object({ v: version, type: z.literal('CHAIR_RESULT'), requestId: id, chairId: id, accepted: z.boolean() }),
  z.object({ v: version, type: z.literal('DESK_LAYOUT_UPDATED'), deskId: id, layout: deskLayoutSchema.nullable(), revision: z.number().int() }),
  z.object({ v: version, type: z.literal('GIFT_RECEIVED'), gift }),
  z.object({ v: version, type: z.literal('COMMUNITY_GOAL_UPDATED'), goal: community, revision: z.number().int() }),
  z.object({ v: version, type: z.literal('EMOTE'), playerId: id, emote }),
  z.object({ v: version, type: z.literal('ERROR'), code: z.string(), message: z.string() }),
  z.object({ v: version, type: z.literal('PONG') }),
]);

export type RoomClientMessage = z.infer<typeof clientMessage>;
export type RoomServerMessage = z.infer<typeof serverMessage>;
export type RoomTransform = z.infer<typeof transform>;
export type RoomProfile = z.infer<typeof profile>;
