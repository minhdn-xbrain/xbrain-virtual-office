import { z } from 'zod';
import { applyOfficeCommand } from '../../src/app/officeCommands';
import type { EconomyCommandEnvelope, EconomyCommandResult, OfficeWorldState } from '../../src/kernel/ports/officeSave';
import type { SessionUser } from '../../src/kernel/types/identity';
import { evaluateUnlockedAchievements } from '../../src/modules/activities/achievements';
import { getCatalogItemById } from '../../src/modules/inventory';
import { OFFICE_MAP_DATA } from '../../src/world/map/officeMapData';
import { isRevisionConflict, loadCommandSnapshot, profileWrites, worldWrites } from '../database/officeRepository';
import { ApiError } from '../middleware/http';
import { requireAdmin } from './auth';

const itemId = z.string().max(80).refine((id) => Boolean(getCatalogItemById(id)));
const deskId = z.string().max(80).refine((id) => OFFICE_MAP_DATA.desks.some((desk) => desk.id === id));
const achievementId = z.enum([
  'ach_newcomer', 'ach_shopper', 'ach_desk_master', 'ach_pet_friend',
  'ach_arcade_pro', 'ach_detective', 'ach_generous', 'ach_overtime_hero',
]);
const slotItem = itemId.nullable();
const deskSlots = z.object({
  slot_01: slotItem, slot_02: slotItem, slot_03: slotItem, slot_04: slotItem,
  slot_05: slotItem, slot_06: slotItem, slot_07: slotItem, slot_08: slotItem,
});
const commandInput = z.object({
  command: z.object({
    idempotencyKey: z.string().regex(/^[a-zA-Z0-9:._-]{1,128}$/),
    type: z.string().max(40),
    payload: z.unknown().optional(),
  }),
});

export function visibleWorld(world: OfficeWorldState, user: SessionUser): OfficeWorldState {
  return user.roles.includes('admin') ? world : { ...world, auditLogs: [] };
}

async function validateCommand(
  input: z.infer<typeof commandInput>['command'], db: D1Database, user: SessionUser, now: number,
): Promise<EconomyCommandEnvelope> {
  const { type, payload } = input;
  const context = { idempotencyKey: `command:${input.idempotencyKey}`, playerId: user.id, clientTimestamp: now };
  switch (type) {
    case 'PURCHASE_ITEM':
    case 'EQUIP_ITEM':
      return { ...context, type, payload: z.object({ itemId }).parse(payload) };
    case 'CLAIM_DESK':
      return { ...context, type, payload: { ...z.object({ deskId }).parse(payload), playerName: user.displayName } };
    case 'RELEASE_DESK':
      return { ...context, type, payload: z.object({ deskId: deskId.nullish() }).nullish().parse(payload) };
    case 'SAVE_DESK_LAYOUT':
      return { ...context, type, payload: z.object({ deskId, slots: deskSlots }).parse(payload) };
    case 'EQUIP_PET':
      return { ...context, type, payload: z.object({
        petId: itemId, accessoryId: itemId.nullable(), nickname: z.string().trim().max(18),
      }).nullable().parse(payload) };
    case 'CLAIM_ACHIEVEMENT':
      return { ...context, type, payload: z.object({ achievementId }).parse(payload) };
    case 'EQUIP_BADGE':
      return { ...context, type, payload: z.object({ achievementId: achievementId.nullable() }).parse(payload) };
    case 'CLAIM_QUEST':
      return { ...context, type, payload: z.object({
        questId: z.enum(['quest_morning_start', 'quest_arcade_play', 'quest_desk_decor', 'quest_friendly_colleague', 'quest_office_detective']),
      }).parse(payload) };
    case 'SET_SEASONAL_EVENT':
      requireAdmin(user);
      return { ...context, type, payload: {
        ...z.object({ eventId: z.enum(['normal', 'tet', 'christmas', 'birthday']) }).parse(payload), audit: true,
      } };
    case 'SEND_GIFT': {
      const gift = z.object({ itemId, toPlayerId: z.string().max(80).optional(), recipientId: z.string().max(80).optional() }).parse(payload);
      const target = gift.toPlayerId ?? gift.recipientId;
      if (!target || target === user.id) throw new ApiError(400, 'INVALID_RECIPIENT', 'Select another employee.');
      const name = await db.prepare('SELECT display_name FROM employee_accounts WHERE id = ?').bind(target).first<string>('display_name');
      if (!name) throw new ApiError(400, 'INVALID_RECIPIENT', 'Select an existing employee.');
      return { ...context, type, payload: { itemId: gift.itemId, toPlayerId: target, toPlayerName: name } };
    }
    case 'CLAIM_REWARD':
    case 'SUBMIT_GAME_SCORE':
    case 'COLLECT_HIDDEN_OBJECT':
    case 'RECORD_ACTIVITY_EVENT':
    case 'CLAIM_COMMUNITY_GOAL':
      throw new ApiError(422, 'COMMAND_UNAVAILABLE', 'This command requires server-side evidence unavailable in the Cloudflare runtime.');
    default:
      throw new ApiError(400, 'UNKNOWN_COMMAND', 'The command is not recognized.');
  }
}

export async function submitCommand(db: D1Database, user: SessionUser, body: unknown): Promise<{
  result: EconomyCommandResult; before?: OfficeWorldState; revision?: number; command: EconomyCommandEnvelope; now: number;
}> {
  if (user.accountType !== 'employee') {
    throw new ApiError(403, 'EMPLOYEE_REQUIRED', 'Persistent commands require an employee account.');
  }
  const { command: input } = commandInput.parse(body);
  const now = Date.now();
  const command = await validateCommand(input, db, user, now);
  const fingerprint = JSON.stringify([command.type, command.payload]);
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await loadCommandSnapshot(db, user.id, input.idempotencyKey, now);
    if (snapshot.fingerprint !== undefined) {
      if (snapshot.fingerprint !== fingerprint) {
        throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This key was already used for a different command.');
      }
      return { result: { ok: true, deduplicated: true, coinsDelta: 0, profile: snapshot.profile, world: snapshot.world }, command, now };
    }
    if (command.type === 'RELEASE_DESK' && snapshot.profile.claimedDeskId) {
      const { payload } = command;
      if (payload && 'deskId' in payload && payload.deskId && payload.deskId !== snapshot.profile.claimedDeskId) {
        throw new ApiError(422, 'COMMAND_REJECTED', 'You can release only the desk assigned to you.');
      }
    }
    const result = applyOfficeCommand(structuredClone(snapshot.profile), structuredClone(snapshot.world), command, now);
    if (!result.ok) return { result, command, now };
    result.profile.unlockedAchievements = evaluateUnlockedAchievements(result.profile);
    try {
      await db.batch([
        ...worldWrites(db, snapshot.revision, snapshot.world, result.world, now),
        ...profileWrites(db, snapshot.profile, result.profile, now),
        db.prepare('INSERT INTO command_idempotency VALUES (?, ?, ?, ?)').bind(user.id, input.idempotencyKey, fingerprint, now),
      ]);
      return { result, before: snapshot.world, revision: snapshot.revision + 1, command, now };
    } catch (error) {
      if (!isRevisionConflict(error)) throw error;
    }
  }
  throw new ApiError(409, 'WRITE_CONFLICT', 'Office state changed. Please retry the command.');
}
