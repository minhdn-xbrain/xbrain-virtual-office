import { canonicalFingerprint, businessKeyForClaim, validateEvidence, verifyActivity, verifyCommunityGoal, verifyGame, verifyHiddenObject, type CommandContext, type CommandEvidence, type InteractionPose } from '../../app/commandEvidence';
import { canRunOfficeCommand, isOfficeCommand, runtimeCommandPolicies } from '../../app/runtimeCommandPolicy';
import { normalizeCommunityGoal } from '../../modules/activities/quests/domain/communityGoal';
import { getIsoWeekKey } from '../../kernel/types/dateKeys';
import type { ActivityKind } from '../../kernel/types/activity';
import type { SessionUser } from '../../kernel/types/identity';
import type { GameSessionPort } from '../../kernel/ports/GameSessionPort';
import type { GameInput } from '../../modules/activities/minigames/domain/gameSession';
import type { MiniGameId } from '../../kernel/types/activity';
import { LocalGameSessions } from './LocalGameSessions';
import type { ClockPort } from '../../kernel/ports/ClockPort';
import { SCHEMA_VERSION, type EconomyCommandEnvelope, type EconomyCommandResult, type OfficeCommandRequest, type OfficeWorldPatch, type OfficeWorldState, type PlayerProfileState } from '../../kernel/ports/officeSave';
import type { PersistencePort } from '../../kernel/ports/PersistencePort';
import type { AchievementId } from '../../kernel/types/activity';
import type { EmployeeId } from '../../kernel/types/actor';
import type { DailyCapsState } from '../../kernel/types/economy';
import type { GraphicsQuality } from '../../kernel/types/world';
import { isOfficeWorld, isPlayerProfile } from './officeSaveValidation';
import { GRAPHICS_STORAGE_KEY, PROFILE_STORAGE_PREFIX, readSchemaRecord, isRecord, withBrandStorageKeys, WORLD_STORAGE_KEY } from './storageSchema';

const COMMIT_KEY = `${WORLD_STORAGE_KEY}.commit`;
type Receipt = Pick<EconomyCommandResult, 'coinsDelta' | 'meta'> & { fingerprint: string };
interface LocalCommit {
  schemaVersion: typeof SCHEMA_VERSION;
  revision: number;
  world?: OfficeWorldState;
  players: Record<string, PlayerProfileState>;
  receipts: Record<string, Record<string, Receipt>>;
  entitlements: Record<string, Record<string, true>>;
}
const emptyCommit = (): LocalCommit => ({ schemaVersion: SCHEMA_VERSION, revision: 0, players: {}, receipts: {}, entitlements: {} });

const UNBOUND_ACTOR = 'guest:uninitialized';

export interface OfficeSaveRules {
  clock: ClockPort;
  deskOwners(layouts: OfficeWorldState['deskLayouts']): OfficeWorldState['deskOwners'];
  createGuest(actorId: EmployeeId, now?: number, timeZone?: string): PlayerProfileState;
  createProfile(actorId: EmployeeId, now: number, timeZone?: string): PlayerProfileState;
  createWorld(supportsDemoNPCs: boolean, now: number, timeZone?: string): OfficeWorldState;
  normalizeQuests(profile: PlayerProfileState, now: number, timeZone?: string): PlayerProfileState;
  normalizeCaps(caps: DailyCapsState, now: number, timeZone?: string): DailyCapsState;
  evaluateAchievements(profile: PlayerProfileState): AchievementId[];
  parseGraphicsQuality(value: string | null): GraphicsQuality;
  applyCommand(profile: PlayerProfileState, world: OfficeWorldState, command: EconomyCommandEnvelope, now: number, timeZone?: string): EconomyCommandResult;
}

export interface LocalPersistenceAdapterOptions {
  supportsDemoNPCs?: boolean;
  clock?: ClockPort;
  timeZone?: string;
  currentSession?: () => SessionUser | null;
  position?: (actorId: string) => InteractionPose | null;
  currentActorId?: () => EmployeeId | undefined;
  /** Optional custom storage backend for deterministic unit tests */
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

function getSafeStorage(
  custom?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null,
): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null {
  if (custom !== undefined) return custom;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export class LocalPersistenceAdapter implements PersistencePort, GameSessionPort {
  public readonly mode = 'local-storage' as const;
  private readonly supportsDemoNPCs: boolean;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private writeQueue: Promise<void> = Promise.resolve();
  private readonly memoryFallback = new Map<string, string>();
  private readonly memoryOnlyKeys = new Set<string>();
  private readonly games: LocalGameSessions;
  private readonly getActorId: () => EmployeeId;

  constructor(private readonly rules: OfficeSaveRules, private readonly options?: LocalPersistenceAdapterOptions) {
    this.supportsDemoNPCs = options?.supportsDemoNPCs ?? true;
    this.storage = withBrandStorageKeys(getSafeStorage(options?.storage));
    this.getActorId = () => options?.currentActorId?.() ?? UNBOUND_ACTOR;
    this.games = new LocalGameSessions(rules.clock, this.getActorId, this.storage);
  }

  startGame(actorId: string, gameId: MiniGameId, operationId: string) {
    return this.enqueue(() => this.games.startGame(actorId, gameId, operationId));
  }

  playGame(actorId: string, sessionId: string, sequence: number, input: GameInput) {
    return this.enqueue(() => this.games.playGame(actorId, sessionId, sequence, input));
  }

  clearGames(): void {
    this.games.clear();
  }

  private get timeZone(): string | undefined {
    return this.options?.timeZone;
  }

  private readCommit(): LocalCommit {
    const saved = readSchemaRecord(this.readRaw(COMMIT_KEY));
    if (!saved) return emptyCommit();
    if (!isRecord(saved.players) || !isRecord(saved.receipts) || !isRecord(saved.entitlements) ||
        typeof saved.revision !== 'number' || (saved.world && !isOfficeWorld(saved.world))) {
      throw new Error('Invalid local office commit');
    }
    return saved as unknown as LocalCommit;
  }

  private writeCommit(commit: LocalCommit): void {
    const raw = JSON.stringify(commit);
    if (this.storage) this.storage.setItem(COMMIT_KEY, raw);
    else this.memoryFallback.set(COMMIT_KEY, raw);
  }

  private readRaw(key: string): string | null {
    if (this.storage && !this.memoryOnlyKeys.has(key)) {
      try {
        return this.storage.getItem(key);
      } catch {
        return this.memoryFallback.get(key) ?? null;
      }
    }
    return this.memoryFallback.get(key) ?? null;
  }

  private writeRaw(key: string, value: string): void {
    this.memoryFallback.set(key, value);
    if (this.storage) {
      try {
        this.storage.setItem(key, value);
        this.memoryOnlyKeys.delete(key);
      } catch {
        this.memoryOnlyKeys.add(key);
      }
    }
  }

  async loadPlayerProfile(playerId: EmployeeId = this.getActorId()): Promise<PlayerProfileState> {
    if (playerId.startsWith('guest:')) {
      return this.rules.createGuest(playerId, this.rules.clock.now(playerId), this.timeZone);
    }
    const key = `${PROFILE_STORAGE_PREFIX}${playerId}`;
    const now = this.rules.clock.now(playerId);
    const records = this.readCommit().players;
    const saved = Object.hasOwn(records, playerId) ? records[playerId] : readSchemaRecord(this.readRaw(key));
    if (!isPlayerProfile(saved, playerId)) {
      const profile = this.rules.createProfile(playerId, now, this.timeZone);
      this.writeRaw(key, JSON.stringify(profile));
      return profile;
    }

    const profile = this.rules.normalizeQuests({
      ...saved,
      walletBalance: Math.max(0, Math.floor(saved.walletBalance)),
      dailyCaps: this.rules.normalizeCaps(saved.dailyCaps, now, this.timeZone),
    }, now, this.timeZone);
    const previousClaim = profile.transactions.find(({ source }) => source === 'community_goal');
    const communityClaimWeek = profile.communityClaimWeek ?? (previousClaim && getIsoWeekKey(previousClaim.createdAt, this.timeZone));
    return { ...profile, ...(communityClaimWeek ? { communityClaimWeek } : {}), unlockedAchievements: this.rules.evaluateAchievements(profile) };
  }

  async loadOfficeWorldState(actorId: EmployeeId = this.getActorId()): Promise<OfficeWorldState> {
    const saved = this.readCommit().world ?? readSchemaRecord(this.readRaw(WORLD_STORAGE_KEY));
    const now = this.rules.clock.now(actorId);
    if (isOfficeWorld(saved)) return { ...saved, communityGoal: normalizeCommunityGoal(saved.communityGoal, now, this.timeZone) };

    const world = this.rules.createWorld(this.supportsDemoNPCs, now, this.timeZone);
    this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(world));
    return world;
  }

  loadSnapshot(actorId: EmployeeId) {
    return this.enqueue(async () => ({
      profile: await this.loadPlayerProfile(actorId), world: await this.loadOfficeWorldState(actorId),
      revision: this.readCommit().revision, serverTimestamp: this.rules.clock.now(actorId), timeZone: this.timeZone,
    }));
  }

  saveOfficeWorldState(world: OfficeWorldState, _actorId: EmployeeId = this.getActorId()): Promise<void> {
    return this.enqueue(() => this.writeWorld(world));
  }

  updateOfficeWorldState(
    actorId: EmployeeId,
    patch: OfficeWorldPatch,
  ): Promise<OfficeWorldState> {
    return this.enqueue(async () => {
      const current = await this.loadOfficeWorldState(actorId);
      const { auditEntry, ...settings } = patch;
      const world = {
        ...current,
        ...settings,
        auditLogs: [...current.auditLogs, auditEntry].slice(-250),
      };
      this.writeWorld(world);
      return world;
    });
  }

  private writeWorld(world: OfficeWorldState): void {
    const normalized: OfficeWorldState = {
      ...world,
      deskOwners: this.rules.deskOwners(world.deskLayouts),
      auditLogs: world.auditLogs.slice(-250),
    };
    const commit = this.readCommit();
    this.writeCommit({ ...commit, revision: commit.revision + 1, world: normalized });
  }

  loadGraphicsQuality(_actorId: EmployeeId = this.getActorId()): GraphicsQuality {
    const saved = readSchemaRecord(this.readRaw(GRAPHICS_STORAGE_KEY));
    const quality = saved?.quality;
    return this.rules.parseGraphicsQuality(typeof quality === 'string' ? quality : null);
  }

  saveGraphicsQuality(quality: GraphicsQuality, _actorId: EmployeeId = this.getActorId()): void {
    this.writeRaw(GRAPHICS_STORAGE_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, quality }));
  }

  private enqueue<T>(operation: () => T | Promise<T>): Promise<T> {
    const pending = this.writeQueue.then(() => {
      if (this.storage && typeof navigator !== 'undefined' && navigator.locks) {
        return navigator.locks.request(COMMIT_KEY, async () => operation());
      }
      if (this.storage && typeof window !== 'undefined' && this.options?.storage === undefined) {
        throw new Error('Trình duyệt không hỗ trợ lưu trạng thái văn phòng an toàn.');
      }
      return operation();
    });
    this.writeQueue = pending.then(() => undefined, () => undefined);
    return pending;
  }

  submitCommand(command: OfficeCommandRequest, actorId: EmployeeId = command.playerId): Promise<EconomyCommandResult> {
    return this.enqueue(() => this.execute(command, actorId));
  }

  recordActivity(actorId: EmployeeId, kind: ActivityKind, eventId: string): Promise<EconomyCommandResult> {
    return this.enqueue(() => this.execute({
      type: 'RECORD_ACTIVITY_EVENT', payload: { kind }, playerId: actorId,
      idempotencyKey: `@activity:${kind}:${eventId}`, clientTimestamp: 0,
    }, actorId, { kind, eventId }));
  }

  private async execute(command: OfficeCommandRequest, actorId: EmployeeId,
    activity?: { kind: ActivityKind; eventId: string },
  ): Promise<EconomyCommandResult> {
    const now = this.rules.clock.now(actorId);
    const user = this.options?.currentSession?.();
    if (actorId !== command.playerId || (this.options?.currentActorId && this.getActorId() !== actorId)) {
      throw new Error('Actor does not own submitted command');
    }
    const profile = await this.loadPlayerProfile(actorId);
    const world = await this.loadOfficeWorldState(actorId);
    const reject = (errorCode: string, errorVi: string): EconomyCommandResult => ({ ok: false, errorCode, errorVi, profile, world });
    if (actorId.startsWith('guest:') || (this.options?.currentSession && !canRunOfficeCommand(user ?? null, command.type))) {
      return reject('COMMAND_FORBIDDEN', 'Thao tác này yêu cầu quyền của nhân viên.');
    }
    if (!isOfficeCommand(command.type)) return reject('UNKNOWN_COMMAND', 'Lệnh không tồn tại.');
    const access = runtimeCommandPolicies[command.type].local;
    if (access === 'unsupported' || (access === 'internal-only' && !activity) ||
        (!activity && !/^[a-zA-Z0-9:._-]{1,128}$/.test(command.idempotencyKey))) {
      return reject('COMMAND_UNAVAILABLE', 'Thao tác này không khả dụng.');
    }
    const commit = this.readCommit();
    const fingerprint = canonicalFingerprint(command.type, activity ?? command.payload);
    const receipts = Object.hasOwn(commit.receipts, actorId) ? commit.receipts[actorId] : {};
    const previous = Object.hasOwn(receipts, command.idempotencyKey) ? receipts[command.idempotencyKey] : undefined;
    if (previous) {
      if (previous.fingerprint !== fingerprint) return reject('IDEMPOTENCY_CONFLICT', 'Mã thao tác đã được dùng cho lệnh khác.');
      return { ok: true, deduplicated: true, coinsDelta: previous.coinsDelta, meta: previous.meta,
        commandId: command.idempotencyKey, revision: commit.revision, profile, world };
    }

    const context: CommandContext = { actorId, runtime: 'local', authorityId: actorId, now, timeZone: this.timeZone };
    let verified: EconomyCommandEnvelope = command as EconomyCommandEnvelope;
    let evidence: CommandEvidence | null = null;
    let target = '';
    if (command.type === 'COLLECT_HIDDEN_OBJECT' && command.payload && 'hiddenId' in command.payload) {
      target = command.payload.hiddenId;
      evidence = await verifyHiddenObject(context, target, { position: async () => this.options?.position?.(actorId) ?? null });
    } else if (command.type === 'SUBMIT_GAME_SCORE' && command.payload && 'sessionId' in command.payload) {
      target = String(command.payload.sessionId);
      evidence = await verifyGame(context, target, { completedGame: (id) => this.games.completedGame(actorId, id) });
      if (evidence?.action === 'SUBMIT_GAME_SCORE') {
        verified = { ...command, payload: { proof: evidence.proof, playerName: user?.displayName ?? actorId } };
      }
    } else if (command.type === 'CLAIM_COMMUNITY_GOAL') {
      target = world.communityGoal.weekKey;
      if (!command.payload || !('weekKey' in command.payload) || command.payload.weekKey === target) {
        evidence = verifyCommunityGoal(context, world);
      }
      verified = { ...command, payload: {} };
    } else if (activity) {
      evidence = verifyActivity(context, activity.kind, activity.eventId);
      target = evidence.target;
    }
    if ((access === 'evidence-required' || access === 'internal-only') &&
        (!evidence || !validateEvidence(evidence, { ...context, now: this.rules.clock.now(actorId) }, command.type, target))) {
      return reject('EVIDENCE_REQUIRED', 'Không thể xác minh thao tác này.');
    }
    if (this.options?.currentActorId && this.getActorId() !== actorId) return reject('SESSION_CHANGED', 'Phiên đăng nhập đã thay đổi.');
    const businessKey = evidence?.businessKey ?? businessKeyForClaim(command.type, profile,
      verified.payload && 'questId' in verified.payload ? verified.payload.questId :
      verified.payload && 'achievementId' in verified.payload ? verified.payload.achievementId ?? '' : '');
    const entitlements = Object.hasOwn(commit.entitlements, actorId) ? commit.entitlements[actorId] : {};
    if (businessKey && Object.hasOwn(entitlements, businessKey)) {
      return reject('ENTITLEMENT_CONSUMED', 'Hoạt động này đã được ghi nhận.');
    }
    const result = this.rules.applyCommand(profile, world, verified, now, this.timeZone);
    if (!result.ok) return { ...result, errorCode: result.errorCode ?? 'COMMAND_REJECTED' };
    if (result.deduplicated) return result;
    const nextProfile = { ...result.profile, unlockedAchievements: this.rules.evaluateAchievements(result.profile) };
    const nextWorld = { ...result.world, auditLogs: result.world.auditLogs.slice(-250) };
    const next = {
      ...commit, revision: commit.revision + 1, world: nextWorld,
      players: { ...commit.players, [actorId]: nextProfile },
      receipts: { ...commit.receipts, [actorId]: {
        ...receipts, [command.idempotencyKey]: { fingerprint, coinsDelta: result.coinsDelta, meta: result.meta },
      } },
      entitlements: businessKey ? { ...commit.entitlements, [actorId]: { ...entitlements, [businessKey]: true as const } } : commit.entitlements,
    };
    this.writeCommit(next);
    return { ...result, profile: nextProfile, world: nextWorld, revision: next.revision, commandId: command.idempotencyKey };
  }
}
