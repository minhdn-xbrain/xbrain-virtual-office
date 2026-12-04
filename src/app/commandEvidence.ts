import type { EconomyCommandType, OfficeWorldState, PlayerProfileState } from '../kernel/ports/officeSave';
import type { ActivityKind, GameResultProof } from '../kernel/types/activity';
import { getIsoWeekKey, getLocalDateKey } from '../kernel/types/dateKeys';
import { getDailyHiddenObjects } from '../modules/activities/quests/domain/dailyQuests';
import type { OfficeRuntime } from './runtimeCommandPolicy';

export type EvidenceAction = 'COLLECT_HIDDEN_OBJECT' | 'SUBMIT_GAME_SCORE' | 'CLAIM_COMMUNITY_GOAL' | 'RECORD_ACTIVITY_EVENT' | 'CLAIM_REWARD';

export interface CommandContext {
  actorId: string;
  runtime: OfficeRuntime;
  authorityId: string;
  now: number;
  timeZone?: string;
}

export interface InteractionPose {
  x: number;
  z: number;
  y: number;
  isMoving?: boolean;
  sittingChairId?: string | null;
}

export interface EvidenceProvider {
  position(): Promise<InteractionPose | null>;
  completedGame(sessionId: string): Promise<GameResultProof | null>;
}

const evidenceBrand = Symbol('office command evidence');
type EvidenceData =
  | { action: 'COLLECT_HIDDEN_OBJECT'; target: string }
  | { action: 'SUBMIT_GAME_SCORE'; target: string; proof: GameResultProof }
  | { action: 'CLAIM_COMMUNITY_GOAL'; target: string }
  | { action: 'RECORD_ACTIVITY_EVENT'; target: string; kind: ActivityKind };

export type CommandEvidence = Readonly<EvidenceData & {
  [evidenceBrand]: true;
  actorId: string;
  authorityId: string;
  runtime: OfficeRuntime;
  verifiedAt: number;
  expiresAt: number;
  businessKey: string;
  dateKey: string;
  weekKey: string;
}>;

function issue(context: CommandContext, data: EvidenceData): CommandEvidence {
  return {
    ...data, [evidenceBrand]: true, actorId: context.actorId, authorityId: context.authorityId, runtime: context.runtime,
    verifiedAt: context.now, expiresAt: context.now + 5_000,
    businessKey: `${data.action}:${data.target}`,
    dateKey: getLocalDateKey(context.now, context.timeZone),
    weekKey: getIsoWeekKey(context.now, context.timeZone),
  };
}

export const HIDDEN_INTERACTION_RADIUS = 1.75;

export async function verifyHiddenObject(context: CommandContext, hiddenId: string, provider: Pick<EvidenceProvider, 'position'>) {
  const hidden = getDailyHiddenObjects(getLocalDateKey(context.now, context.timeZone)).find(({ id }) => id === hiddenId);
  if (!hidden) return null;
  const pose = await provider.position();
  if (!pose || pose.sittingChairId || pose.isMoving || !Number.isFinite(pose.y) || Math.abs(pose.y) > 0.3 ||
      !(Math.hypot(pose.x - hidden.x, pose.z - hidden.z) <= HIDDEN_INTERACTION_RADIUS)) return null;
  return issue(context, { action: 'COLLECT_HIDDEN_OBJECT', target: hiddenId });
}

export async function verifyGame(context: CommandContext, sessionId: string, provider: Pick<EvidenceProvider, 'completedGame'>) {
  const proof = await provider.completedGame(sessionId);
  return proof ? issue(context, { action: 'SUBMIT_GAME_SCORE', target: sessionId, proof }) : null;
}

export function verifyCommunityGoal(context: CommandContext, world: OfficeWorldState) {
  const goal = world.communityGoal;
  if (goal.weekKey !== getIsoWeekKey(context.now, context.timeZone) || goal.currentCount < goal.targetCount) return null;
  return issue(context, { action: 'CLAIM_COMMUNITY_GOAL', target: goal.weekKey });
}

export function verifyActivity(context: CommandContext, kind: ActivityKind, eventId: string) {
  return issue(context, { action: 'RECORD_ACTIVITY_EVENT', kind, target: `${kind}:${eventId}` });
}

export function validateEvidence(evidence: CommandEvidence, context: CommandContext, action: EconomyCommandType, target: string): boolean {
  return evidence[evidenceBrand] === true && evidence.actorId === context.actorId && evidence.runtime === context.runtime &&
    evidence.authorityId === context.authorityId && evidence.action === action && evidence.target === target &&
    context.now >= evidence.verifiedAt && context.now < evidence.expiresAt &&
    evidence.dateKey === getLocalDateKey(context.now, context.timeZone) && evidence.weekKey === getIsoWeekKey(context.now, context.timeZone);
}

export function businessKeyForClaim(type: EconomyCommandType, profile: PlayerProfileState, target: string): string | undefined {
  if (type === 'CLAIM_QUEST') return `quest:${profile.questsDateKey}:${target}`;
  if (type === 'CLAIM_ACHIEVEMENT') return `achievement:${target}`;
}

export function canonicalFingerprint(type: string, payload: unknown): string {
  function canonical(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(canonical);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
        .map(([key, entry]) => [key, canonical(entry)]));
    }
    return value;
  }
  return JSON.stringify([type, canonical(payload ?? null)]);
}
