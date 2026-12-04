import {
  businessKeyForClaim, canonicalFingerprint, validateEvidence, verifyActivity, verifyCommunityGoal, verifyGame, verifyHiddenObject,
  type CommandContext, type CommandEvidence, type EvidenceProvider,
} from '../../src/app/commandEvidence';
import { applyOfficeCommand } from '../../src/app/officeCommands';
import { canRunOfficeCommand, runtimeCommandPolicies } from '../../src/app/runtimeCommandPolicy';
import type { EconomyCommandEnvelope, EconomyCommandResult, OfficeWorldState } from '../../src/kernel/ports/officeSave';
import type { ActivityKind } from '../../src/kernel/types/activity';
import type { SessionUser } from '../../src/kernel/types/identity';
import { evaluateUnlockedAchievements } from '../../src/modules/activities/achievements';
import { normalizeCommunityGoal } from '../../src/modules/activities/quests/domain/communityGoal';
import {
  commandReceiptWrite, entitlementWrite, isEntitlementConflict, isRevisionConflict, loadCommandSnapshot, profileWrites, worldWrites,
} from '../database/officeRepository';
import { ApiError } from '../middleware/http';
import { matchesLegacyFingerprint, type CommandIntent } from './commandIntent';

export function visibleWorld(world: OfficeWorldState, user: SessionUser): OfficeWorldState {
  return user.roles.includes('admin') ? world : { ...world, auditLogs: [] };
}

export interface CommandRuntime {
  user: SessionUser;
  authorityId: string;
  timeZone?: string;
  provider?: EvidenceProvider;
  log?: (event: string, details?: Record<string, unknown>) => void;
}

type Execution = {
  result: EconomyCommandResult;
  before?: OfficeWorldState;
  commandType: EconomyCommandEnvelope['type'];
  now: number;
};

type PreparedCommand = { payload: EconomyCommandEnvelope['payload']; evidence?: CommandEvidence; target?: string };

async function prepareCommand(db: D1Database, runtime: CommandRuntime, intent: CommandIntent,
  context: CommandContext, world: OfficeWorldState): Promise<PreparedCommand> {
  switch (intent.type) {
    case 'COLLECT_HIDDEN_OBJECT': {
      const target = intent.payload.hiddenId;
      const evidence = runtime.provider && await verifyHiddenObject(context, target, runtime.provider);
      if (!evidence) break;
      return { payload: intent.payload, evidence, target };
    }
    case 'SUBMIT_GAME_SCORE': {
      const target = intent.payload.sessionId;
      const evidence = runtime.provider && await verifyGame(context, target, runtime.provider);
      if (evidence?.action !== 'SUBMIT_GAME_SCORE') break;
      return { payload: { proof: evidence.proof, playerName: runtime.user.displayName }, evidence, target };
    }
    case 'CLAIM_COMMUNITY_GOAL': {
      const target = world.communityGoal.weekKey;
      if (intent.payload.weekKey && intent.payload.weekKey !== target) break;
      const evidence = verifyCommunityGoal(context, world);
      if (!evidence) break;
      return { payload: {}, evidence, target };
    }
    case 'CLAIM_DESK':
      return { payload: { ...intent.payload, playerName: runtime.user.displayName } };
    case 'SET_SEASONAL_EVENT':
      return { payload: { ...intent.payload, audit: true } };
    case 'SEND_GIFT': {
      const { itemId, toPlayerId } = intent.payload;
      if (!toPlayerId || toPlayerId === runtime.user.id) throw new ApiError(400, 'INVALID_RECIPIENT', 'Select another employee.');
      const name = await db.prepare('SELECT display_name FROM employee_accounts WHERE id = ?').bind(toPlayerId).first<string>('display_name');
      if (!name) throw new ApiError(400, 'INVALID_RECIPIENT', 'Select an existing employee.');
      return { payload: { itemId, toPlayerId, toPlayerName: name } };
    }
    case 'PURCHASE_ITEM':
    case 'EQUIP_ITEM':
    case 'RELEASE_DESK':
    case 'SAVE_DESK_LAYOUT':
    case 'EQUIP_PET':
    case 'CLAIM_QUEST':
    case 'CLAIM_ACHIEVEMENT':
    case 'EQUIP_BADGE':
      return { payload: intent.payload };
  }
  runtime.log?.('evidence_rejected');
  throw new ApiError(422, 'EVIDENCE_REQUIRED', 'The office could not verify this interaction.');
}

async function execute(
  db: D1Database, runtime: CommandRuntime, request: Pick<EconomyCommandEnvelope, 'type' | 'idempotencyKey'>,
  fingerprint: string, prepare: (context: CommandContext, world: OfficeWorldState) => Promise<PreparedCommand>,
  matchesLegacy?: (stored: string) => boolean,
): Promise<Execution> {
  const { user, log, timeZone } = runtime;
  const { type, idempotencyKey } = request;
  if (!canRunOfficeCommand(user, type)) throw new ApiError(403, 'COMMAND_FORBIDDEN', 'This action requires employee permissions.');
  for (let attempt = 0; attempt < 5; attempt++) {
    const now = Date.now();
    const snapshot = await loadCommandSnapshot(db, user.id, idempotencyKey, now, timeZone);
    const world = { ...snapshot.world, communityGoal: normalizeCommunityGoal(snapshot.world.communityGoal, now, timeZone) };
    if (snapshot.recorded) {
      const { fingerprint: saved, receipt, version } = snapshot.recorded;
      if (!(version === 2 ? saved === fingerprint : matchesLegacy?.(saved))) {
        log?.('idempotency_conflict');
        throw new ApiError(409, 'IDEMPOTENCY_CONFLICT', 'This key was already used for a different command.');
      }
      log?.('command_deduplicated');
      return { commandType: type, now, result: {
        ok: true, ...receipt, deduplicated: true, commandId: idempotencyKey,
        profile: snapshot.profile, world, revision: snapshot.revision,
      } };
    }
    const context: CommandContext = { actorId: user.id, runtime: 'cloudflare', authorityId: runtime.authorityId, now, timeZone };
    const { payload, evidence, target } = await prepare(context, world);
    const commitTime = Date.now();
    const access = runtimeCommandPolicies[type].cloudflare;
    if (access === 'evidence-required' || access === 'internal-only') {
      if (!evidence || !target) {
        log?.('evidence_missing');
        throw new ApiError(422, 'EVIDENCE_REQUIRED', 'The office could not verify this interaction.');
      }
      if (!validateEvidence(evidence, { ...context, now: commitTime }, type, target)) {
        log?.('evidence_expired');
        continue;
      }
    }
    if (evidence) log?.('evidence_verified');
    if (type === 'RELEASE_DESK' && payload && 'deskId' in payload && payload.deskId && payload.deskId !== snapshot.profile.claimedDeskId) {
      throw new ApiError(422, 'COMMAND_REJECTED', 'You can release only the desk assigned to you.');
    }
    const businessKey = evidence?.businessKey ?? businessKeyForClaim(type, snapshot.profile,
      payload && 'questId' in payload ? payload.questId : payload && 'achievementId' in payload ? payload.achievementId ?? '' : '');
    const command: EconomyCommandEnvelope = { type, payload, playerId: user.id, idempotencyKey: `command:${idempotencyKey}`, clientTimestamp: now };
    const result = applyOfficeCommand(structuredClone(snapshot.profile), structuredClone(world), command, now, timeZone);
    if (!result.ok) return { result, commandType: type, now };
    result.profile.unlockedAchievements = evaluateUnlockedAchievements(result.profile);
    try {
      await db.batch([
        ...worldWrites(db, snapshot.revision, snapshot.world, result.world, now),
        commandReceiptWrite(db, user.id, idempotencyKey, fingerprint, now, result),
        ...(businessKey ? [entitlementWrite(db, user.id, businessKey, idempotencyKey, now)] : []),
        ...profileWrites(db, snapshot.profile, result.profile, now),
      ]);
      log?.('command_committed', { revision: snapshot.revision + 1, coinsDelta: result.coinsDelta ?? 0 });
      return { result: { ...result, commandId: idempotencyKey, revision: snapshot.revision + 1 },
        before: snapshot.world, commandType: type, now };
    } catch (error) {
      if (isEntitlementConflict(error)) {
        log?.('entitlement_consumed');
        throw new ApiError(409, 'ENTITLEMENT_CONSUMED', 'This activity has already been recorded.');
      }
      if (!isRevisionConflict(error)) throw error;
      log?.('revision_conflict', { attempt: attempt + 1 });
    }
  }
  throw new ApiError(409, 'WRITE_CONFLICT', 'Office state changed. Please retry the command.');
}

export function submitCommand(db: D1Database, runtime: CommandRuntime, intent: CommandIntent): Promise<Execution> {
  return execute(db, runtime, intent, canonicalFingerprint(intent.type, intent.payload),
    (context, world) => prepareCommand(db, runtime, intent, context, world),
    (stored) => matchesLegacyFingerprint(intent, stored));
}

export function recordVerifiedActivity(db: D1Database, runtime: CommandRuntime, kind: ActivityKind, eventId: string) {
  const type = 'RECORD_ACTIVITY_EVENT';
  const idempotencyKey = `@activity:${kind}:${eventId}`;
  return execute(db, runtime, { type, idempotencyKey }, canonicalFingerprint(type, { kind, eventId }), async (context) => {
    const evidence = verifyActivity(context, kind, eventId);
    return { payload: { kind }, evidence, target: evidence.target };
  });
}
