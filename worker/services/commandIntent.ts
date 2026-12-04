import { z } from 'zod';
import { canonicalFingerprint } from '../../src/app/commandEvidence';
import { isOfficeCommand, runtimeCommandPolicies } from '../../src/app/runtimeCommandPolicy';
import type { EconomyCommandType } from '../../src/kernel/ports/officeSave';
import { getCatalogItemById } from '../../src/modules/inventory';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { ApiError } from '../middleware/http';

const itemId = z.string().max(80).refine((id) => Boolean(getCatalogItemById(id)));
const deskId = z.string().max(80).refine((id) => OFFICE_MAP_DATA.desks.some((desk) => desk.id === id));
const achievementId = z.enum([
  'ach_newcomer', 'ach_shopper', 'ach_desk_master', 'ach_pet_friend',
  'ach_arcade_pro', 'ach_detective', 'ach_generous', 'ach_overtime_hero',
]);
const slot = itemId.nullable();
const item = z.object({ itemId });
export const operationId = z.string().regex(/^[a-zA-Z0-9:._-]{1,128}$/);
export const gameSessionId = z.uuid();

const schemas = {
  PURCHASE_ITEM: item,
  EQUIP_ITEM: item,
  CLAIM_DESK: z.object({ deskId }),
  RELEASE_DESK: z.object({ deskId: deskId.nullish() }).nullish().transform((input) => input?.deskId ? { deskId: input.deskId } : null),
  SAVE_DESK_LAYOUT: z.object({ deskId, slots: z.object({
    slot_01: slot, slot_02: slot, slot_03: slot, slot_04: slot,
    slot_05: slot, slot_06: slot, slot_07: slot, slot_08: slot,
  }) }),
  EQUIP_PET: z.object({
    petId: itemId, accessoryId: itemId.nullable(), nickname: z.string().trim().max(18),
  }).nullable(),
  CLAIM_ACHIEVEMENT: z.object({ achievementId }),
  EQUIP_BADGE: z.object({ achievementId: achievementId.nullable() }),
  CLAIM_QUEST: z.object({
    questId: z.enum(['quest_morning_start', 'quest_arcade_play', 'quest_desk_decor', 'quest_friendly_colleague', 'quest_office_detective']),
    dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  SET_SEASONAL_EVENT: z.object({ eventId: z.enum(['normal', 'tet', 'christmas', 'birthday']) }),
  SEND_GIFT: z.object({ itemId, toPlayerId: z.string().max(80).optional(), recipientId: z.string().max(80).optional() })
    .transform(({ itemId, toPlayerId, recipientId }) => ({ itemId, toPlayerId: toPlayerId ?? recipientId ?? '' })),
  COLLECT_HIDDEN_OBJECT: z.strictObject({ hiddenId: z.string().regex(/^hidden-\d{4}-\d{2}-\d{2}-[1-5]$/) }),
  SUBMIT_GAME_SCORE: z.strictObject({ sessionId: gameSessionId }),
  CLAIM_COMMUNITY_GOAL: z.strictObject({ weekKey: z.string().regex(/^\d{4}-W\d{2}$/).optional() }),
  CLAIM_REWARD: null,
  RECORD_ACTIVITY_EVENT: null,
} satisfies Record<EconomyCommandType, z.ZodType | null>;

const envelope = z.object({ expectedActorId: z.string().min(1).max(100).optional(), command: z.object({
  idempotencyKey: operationId, interactionId: operationId.optional(), type: z.string().max(40), payload: z.unknown().optional(),
}) });

type PublicType = Exclude<EconomyCommandType, 'RECORD_ACTIVITY_EVENT' | 'CLAIM_REWARD'>;
export type CommandIntent = {
  [K in PublicType]: { type: K; payload: z.output<(typeof schemas)[K]> } & { idempotencyKey: string; interactionId?: string };
}[PublicType];

export function parseCommandIntent(body: unknown, actorId?: string): CommandIntent {
  const { command: input, expectedActorId } = envelope.parse(body);
  if (expectedActorId !== undefined && expectedActorId !== actorId) {
    throw new ApiError(409, 'SESSION_CHANGED', 'The session changed before the command could be processed.');
  }
  if (!isOfficeCommand(input.type)) throw new ApiError(400, 'UNKNOWN_COMMAND', 'The command is not recognized.');
  const schema = schemas[input.type];
  if (!schema || ['unsupported', 'internal-only'].includes(runtimeCommandPolicies[input.type].cloudflare)) {
    throw new ApiError(422, 'COMMAND_UNAVAILABLE', 'This command is unavailable to clients.');
  }
  // The same discriminator selects the payload schema and the resulting intent type.
  return { ...input, payload: schema.parse(input.payload) } as CommandIntent;
}

export function matchesLegacyFingerprint(intent: CommandIntent, stored: string): boolean {
  const [type, payload] = JSON.parse(stored);
  if (type !== intent.type) return false;
  const legacy = schemas[intent.type].safeParse(payload);
  return legacy.success && canonicalFingerprint(type, legacy.data) === canonicalFingerprint(intent.type, intent.payload);
}
