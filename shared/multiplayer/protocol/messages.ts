import { MAX_OFFICE_MOMENTS, OFFICE_MOMENT_KINDS } from '../../../src/kernel/types/officeMoment';
import { DESK_SHOWCASE_THEMES, MAX_SHOWCASE_TITLE } from '../../../src/kernel/types/customization';
import { EMOTE_TYPES } from '../../../src/kernel/types/social';
import { z } from 'zod';

import { PRIMARY_OFFICE_ROOM_ID, ROOM_PROTOCOL_VERSION } from './version';
import {
  itemBehaviorIdSchema,
  itemBehaviorValueSchema,
  officePropAction,
  transform,
  worldAction,
} from '../types/world';

const version = z.literal(ROOM_PROTOCOL_VERSION);
const id = z.string().min(1).max(128);
const avatarId = z.string().regex(/^[a-z0-9_-]{1,32}$/);
const emote = z.enum(EMOTE_TYPES);
const channel = z.enum(['proximity', 'meeting:A03']);
const status = z.enum(['available', 'focus', 'meeting', 'coffee']);
export const profile = z
  .object({
    avatarPresetId: avatarId,
    clothingColorId: avatarId,
    hasGlasses: z.boolean(),
    hasHeadphones: z.boolean(),
    workingStatus: status,
    heldItem: z.enum(['laptop', 'coffee']).nullable(),
  })
  .partial();
const chat = z.object({
  id,
  senderId: id,
  senderName: z.string().max(24),
  text: z.string().max(140),
  timestamp: z.number(),
  channel,
  senderX: z.number(),
  senderZ: z.number(),
  senderZoneId: z.enum(['A01', 'A02', 'A03', 'A04', 'A05', 'A06']).optional(),
});
const slot = id.nullable();
const deskSlots = z.enum(['slot_01', 'slot_02', 'slot_03', 'slot_04', 'slot_05', 'slot_06', 'slot_07', 'slot_08']);
export const deskLayoutSchema = z.object({
  showcase: z
    .object({
      title: z.string().min(1).max(MAX_SHOWCASE_TITLE),
      theme: z.enum(DESK_SHOWCASE_THEMES),
      publishedAt: z.number(),
    })
    .optional(),
  showcaseScore: z
    .object({
      weekKey: z.string().max(12),
      weekly: z.number().int().nonnegative(),
      total: z.number().int().nonnegative(),
    })
    .optional(),
  slotInstances: z
    .partialRecord(
      deskSlots,
      z.object({
        id,
        definitionVersion: z.number().int().positive(),
        version: z.number().int().nonnegative(),
        behaviors: z
          .record(itemBehaviorIdSchema, itemBehaviorValueSchema)
          .refine((state) => Object.keys(state).length <= 8),
      }),
    )
    .optional(),
  slotEnhancements: z.partialRecord(deskSlots, z.number().int().min(0).max(10)).optional(),
  slotDefinitionVersions: z.partialRecord(deskSlots, z.number().int().nonnegative()).optional(),
  deskId: id,
  ownerId: id,
  ownerName: z.string().max(24),
  version: z.number(),
  updatedAt: z.number(),
  slots: z.object({
    slot_01: slot,
    slot_02: slot,
    slot_03: slot,
    slot_04: slot,
    slot_05: slot,
    slot_06: slot,
    slot_07: slot,
    slot_08: slot,
  }),
});
const gift = z.object({
  id,
  fromPlayerId: id,
  fromPlayerName: z.string().max(24),
  toPlayerId: id,
  toPlayerName: z.string().max(24),
  itemId: id,
  itemNameVi: z.string(),
  createdAt: z.number(),
});
const community = z.object({
  weekKey: z.string(),
  titleVi: z.string(),
  currentCount: z.number(),
  targetCount: z.number(),
  bonusOc: z.number(),
  claimedByPlayer: z.boolean(),
});

export const clientMessage = z.discriminatedUnion('type', [
  z.object({ v: version, type: z.literal('JOIN_ROOM'), profile }),
  z.object({ v: version, type: z.literal('SET_NPC_ENABLED'), requestId: id, enabled: z.boolean() }),
  z.object({ v: version, type: z.literal('MOVEMENT'), sequence: z.number().int().positive(), transform }),
  z.object({
    v: version,
    type: z.literal('TRAVEL'),
    target: z.union([
      z.object({ zoneId: z.enum(['A01', 'A02', 'A03', 'A04', 'A05', 'A06']) }),
      z.object({ deskId: id }),
    ]),
  }),
  z.object({ v: version, type: z.literal('OFFICE_PROP'), key: z.string().uuid(), action: officePropAction }),
  z.object({ v: version, type: z.literal('WORLD_ACTION'), key: z.string().uuid(), action: worldAction }),
  z.object({
    v: version,
    type: z.literal('SFU_REQUEST'),
    requestId: id,
    operation: z.discriminatedUnion('type', [
      z.object({ type: z.literal('start') }),
      z.object({ type: z.literal('answer'), sdp: z.string().min(1).max(12000) }),
      z.object({ type: z.literal('publish') }),
      z.object({ type: z.literal('subscribe'), peerId: id }),
      z.object({ type: z.literal('unsubscribe'), peerId: id }),
      z.object({ type: z.literal('stop') }),
    ]),
  }),
  z.object({ v: version, type: z.literal('CHAT_MESSAGE'), text: z.string().max(500), channel }),
  z.object({ v: version, type: z.literal('REQUEST_SIT'), chairId: id, requestId: id }),
  z.object({ v: version, type: z.literal('RELEASE_CHAIR'), chairId: id }),
  z.object({ v: version, type: z.literal('TRIGGER_EMOTE'), emote }),
  z.object({ v: version, type: z.literal('UPDATE_PROFILE'), profile }),
  z.object({ v: version, type: z.literal('PET_STATE'), transform, behavior: z.enum(['follow', 'rest']) }),
  z.object({ v: version, type: z.literal('DESK_LAYOUT_UPDATE'), deskId: id }),
  z.object({ v: version, type: z.literal('PING'), at: z.number() }),
]);

export const serverMessage = z.discriminatedUnion('type', [
  z.object({
    v: version,
    type: z.literal('ROOM_SNAPSHOT'),
    roomId: z.literal(PRIMARY_OFFICE_ROOM_ID),
    playerId: id,
    epoch: z.string(),
    visibilityRadius: z.number(),
    sfuHz: z.number(),
    sfuMode: z.literal('legacy').optional(),
    sfuExpiresAt: z.number().int().nonnegative().optional(),
    sfuLeaseMs: z.number().int().min(1).max(60_000).optional(),
  }),
  z.object({
    v: version,
    type: z.literal('NPC_SETTING_RESULT'),
    requestId: id,
    ok: z.boolean(),
    error: z.string().optional(),
  }),
  z.object({ v: version, type: z.literal('TRAVEL_RESULT'), accepted: z.boolean(), transform }),
  z.object({
    v: version,
    type: z.literal('MOVEMENT_ACK'),
    sequence: z.number().int(),
    transform,
    corrected: z.boolean(),
    retry: z.boolean().optional(),
  }),
  z.object({
    v: version,
    type: z.literal('OFFICE_PROP_RESULT'),
    key: id,
    ok: z.boolean(),
    error: z.string().optional(),
  }),
  z.object({
    v: version,
    type: z.literal('WORLD_RESULT'),
    key: id,
    ok: z.boolean(),
    error: z.string().optional(),
    inventoryChanged: z.boolean().optional(),
    objectId: id.optional(),
    objectRevision: z.number().int().positive().optional(),
  }),
  z.object({
    v: version,
    type: z.literal('SFU_RESULT'),
    requestId: id,
    ok: z.boolean(),
    offer: z.string().optional(),
    channelId: z.number().int().nonnegative().optional(),
  }),
  z.object({
    v: version,
    type: z.literal('SFU_PEERS'),
    hz: z.number(),
    sfuMode: z.literal('legacy').optional(),
    sfuExpiresAt: z.number().int().nonnegative().optional(),
    sfuLeaseMs: z.number().int().min(1).max(60_000).optional(),
    peers: z.array(z.object({ id, epoch: z.string() })),
  }),
  z.object({ v: version, type: z.literal('CHAT_MESSAGE'), message: chat }),
  z.object({ v: version, type: z.literal('CHAIR_RESULT'), requestId: id, chairId: id, accepted: z.boolean() }),
  z.object({
    v: version,
    type: z.literal('OFFICE_MOMENTS_UPDATED'),
    revision: z.number().int(),
    moments: z
      .array(z.object({ id, kind: z.enum(OFFICE_MOMENT_KINDS), occurredAt: z.number() }))
      .max(MAX_OFFICE_MOMENTS),
  }),
  z.object({
    v: version,
    type: z.literal('DESK_LAYOUT_UPDATED'),
    deskId: id,
    layout: deskLayoutSchema.nullable(),
    revision: z.number().int(),
  }),
  z.object({ v: version, type: z.literal('GIFT_RECEIVED'), gift }),
  z.object({ v: version, type: z.literal('COMMUNITY_GOAL_UPDATED'), goal: community, revision: z.number().int() }),
  z.object({ v: version, type: z.literal('ERROR'), code: z.string(), message: z.string() }),
  z.object({ v: version, type: z.literal('OFFICE_PROFILE_UPDATED'), revision: z.number().int() }),
  z.object({ v: version, type: z.literal('OFFICE_ANNOUNCEMENT_UPDATED'), revision: z.number().int().nonnegative() }),
  z.object({ v: version, type: z.literal('PONG'), at: z.number() }),
]);

export type RoomClientMessage = z.infer<typeof clientMessage>;
export type RoomServerMessage = z.infer<typeof serverMessage>;
export type RoomProfile = z.infer<typeof profile>;

type WithoutVersion<T> = T extends { v: number } ? Omit<T, 'v'> : never;
export type RoomCommand = WithoutVersion<RoomClientMessage>;
export type RoomEvent = WithoutVersion<RoomServerMessage>;
export type SfuOperation = Extract<RoomCommand, { type: 'SFU_REQUEST' }>['operation'];
export type SfuResult = Extract<RoomEvent, { type: 'SFU_RESULT' }>;
export type SfuPeers = Extract<RoomEvent, { type: 'SFU_PEERS' }>;

export function messageText(message: RoomEvent | RoomCommand): string {
  return JSON.stringify({ ...message, v: ROOM_PROTOCOL_VERSION });
}
