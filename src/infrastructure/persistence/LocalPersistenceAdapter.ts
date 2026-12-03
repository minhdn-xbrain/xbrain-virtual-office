import type { ClockPort } from '../../kernel/ports/ClockPort';
import type { EconomyCommandEnvelope, EconomyCommandResult, OfficeWorldPatch, OfficeWorldState, PlayerProfileState } from '../../kernel/ports/officeSave';
import type { PersistencePort } from '../../kernel/ports/PersistencePort';
import type { AchievementId } from '../../kernel/types/activity';
import type { EmployeeId } from '../../kernel/types/actor';
import type { DailyCapsState } from '../../kernel/types/economy';
import type { GraphicsQuality } from '../../kernel/types/world';

export const PERSISTENCE_SCHEMA_VERSION = 2;
const UNBOUND_ACTOR = 'guest:uninitialized';

export interface OfficeSaveRules {
  clock: ClockPort;
  deskOwners(layouts: OfficeWorldState['deskLayouts']): OfficeWorldState['deskOwners'];
  createGuest(actorId: EmployeeId, now?: number): PlayerProfileState;
  createProfile(actorId: EmployeeId, now: number): PlayerProfileState;
  createWorld(supportsDemoNPCs: boolean, now: number): OfficeWorldState;
  normalizeQuests(profile: PlayerProfileState, now: number): PlayerProfileState;
  normalizeCaps(caps: DailyCapsState, now: number): DailyCapsState;
  evaluateAchievements(profile: PlayerProfileState): AchievementId[];
  parseGraphicsQuality(value: string | null): GraphicsQuality;
  applyCommand(profile: PlayerProfileState, world: OfficeWorldState, command: EconomyCommandEnvelope, now: number): EconomyCommandResult;
}

const STORAGE_VERSION = PERSISTENCE_SCHEMA_VERSION;
const PROFILE_STORAGE_PREFIX = `virtual_office_v2_profile_v${STORAGE_VERSION}_`;
const WORLD_STORAGE_KEY = `virtual_office_v2_world_v${STORAGE_VERSION}`;
const GRAPHICS_STORAGE_KEY = `virtual_office_v2_graphics_v${STORAGE_VERSION}`;

export interface LocalPersistenceAdapterOptions {
  supportsDemoNPCs?: boolean;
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

export class LocalPersistenceAdapter implements PersistencePort {
  public readonly mode = 'local-storage' as const;
  private readonly supportsDemoNPCs: boolean;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private writeQueue: Promise<void> = Promise.resolve();
  private readonly memoryFallback = new Map<string, string>();
  private readonly memoryOnlyKeys = new Set<string>();
  private readonly getActorId: () => EmployeeId;


  constructor(private readonly rules: OfficeSaveRules, options?: LocalPersistenceAdapterOptions) {
    this.supportsDemoNPCs = options?.supportsDemoNPCs ?? true;
    this.storage = getSafeStorage(options?.storage);
    this.getActorId = () => options?.currentActorId?.() ?? UNBOUND_ACTOR;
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
      return this.rules.createGuest(playerId, this.rules.clock.now(playerId));
    }
    const key = `${PROFILE_STORAGE_PREFIX}${playerId}`;
    const raw = this.readRaw(key);
    const now = this.rules.clock.now(playerId);
    if (!raw) {
      const fresh = this.rules.createProfile(playerId, now);
      this.writeRaw(key, JSON.stringify(fresh));
      return fresh;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<PlayerProfileState>;
      if (parsed.version !== STORAGE_VERSION || typeof parsed.walletBalance !== 'number') {
        const fresh = this.rules.createProfile(playerId, now);
        this.writeRaw(key, JSON.stringify(fresh));
        return fresh;
      }
      const base = this.rules.createProfile(playerId, now);
      const merged: PlayerProfileState = this.rules.normalizeQuests(
        {
          ...base,
          ...parsed,
          walletBalance: Math.max(0, Math.floor(parsed.walletBalance)),
          dailyCaps: this.rules.normalizeCaps(parsed.dailyCaps ?? base.dailyCaps, now),
          stats: { ...base.stats, ...(parsed.stats ?? {}) },
          quests: { ...base.quests, ...(parsed.quests ?? {}) },
          unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
            ? parsed.unlockedAchievements
            : base.unlockedAchievements,
          claimedAchievements: Array.isArray(parsed.claimedAchievements)
            ? parsed.claimedAchievements
            : [],
          processedIdempotencyKeys: Array.isArray(parsed.processedIdempotencyKeys)
            ? parsed.processedIdempotencyKeys
            : [],
        },
        now,
      );
      merged.unlockedAchievements = this.rules.evaluateAchievements(merged);
      return merged;
    } catch {
      const fresh = this.rules.createProfile(playerId, now);
      this.writeRaw(key, JSON.stringify(fresh));
      return fresh;
    }
  }

  async loadOfficeWorldState(actorId: EmployeeId = this.getActorId()): Promise<OfficeWorldState> {
    const raw = this.readRaw(WORLD_STORAGE_KEY);
    const now = this.rules.clock.now(actorId);
    if (!raw) {
      const fresh = this.rules.createWorld(this.supportsDemoNPCs, now);
      this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<OfficeWorldState>;
      if (parsed.version !== STORAGE_VERSION) {
        const fresh = this.rules.createWorld(this.supportsDemoNPCs, now);
        this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(fresh));
        return fresh;
      }
      const base = this.rules.createWorld(this.supportsDemoNPCs, now);
      return {
        ...base,
        ...parsed,
        deskLayouts: parsed.deskLayouts ?? {},
        deskOwners: parsed.deskOwners ?? this.rules.deskOwners(parsed.deskLayouts ?? {}),
        guestAccessEnabled: parsed.guestAccessEnabled ?? base.guestAccessEnabled,
        announcementMessage: parsed.announcementMessage ?? base.announcementMessage,
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        leaderboards: {
          ...base.leaderboards,
          ...(parsed.leaderboards ?? {}),
        },
        communityGoal: {
          ...base.communityGoal,
          ...(parsed.communityGoal ?? {}),
        },
      };
    } catch {
      const fresh = this.rules.createWorld(this.supportsDemoNPCs, now);
      this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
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
    this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(normalized));
  }

  loadGraphicsQuality(_actorId: EmployeeId = this.getActorId()): GraphicsQuality {
    const raw = this.readRaw(GRAPHICS_STORAGE_KEY);
    return this.rules.parseGraphicsQuality(raw);
  }

  saveGraphicsQuality(quality: GraphicsQuality, _actorId: EmployeeId = this.getActorId()): void {
    this.writeRaw(GRAPHICS_STORAGE_KEY, quality);
  }

  private saveState(profile: PlayerProfileState, world: OfficeWorldState): void {
    const finalized: PlayerProfileState = {
      ...profile,
      unlockedAchievements: this.rules.evaluateAchievements(profile),
    };
    if (!finalized.playerId.startsWith('guest:')) {
      this.writeRaw(`${PROFILE_STORAGE_PREFIX}${finalized.playerId}`, JSON.stringify(finalized));
    }
    this.writeWorld(world);
  }

  private enqueue<T>(operation: () => T | Promise<T>): Promise<T> {
    const pending = this.writeQueue.then(operation);
    this.writeQueue = pending.then(() => undefined, () => undefined);
    return pending;
  }

  submitCommand(
    command: EconomyCommandEnvelope,
    actorId: EmployeeId = command.playerId,
  ): Promise<EconomyCommandResult> {
    return this.enqueue(async () => {
      const now = command.clientTimestamp || this.rules.clock.now(actorId);
      if (actorId !== command.playerId) throw new Error('Actor does not own submitted command');
      if (actorId.startsWith('guest:')) {
        return {
          ok: false,
          errorVi: 'Chế độ Khách không lưu ví, kho đồ, bàn làm việc hoặc phần thưởng OC.',
          profile: this.rules.createGuest(actorId, now),
          world: await this.loadOfficeWorldState(actorId),
        };
      }
      const profile = this.rules.normalizeQuests(await this.loadPlayerProfile(actorId), now);
      const world = await this.loadOfficeWorldState(actorId);
      const result = this.rules.applyCommand(profile, world, command, now);
      if (result.ok && !result.deduplicated) this.saveState(result.profile, result.world);
      return result;
    });
  }
}
