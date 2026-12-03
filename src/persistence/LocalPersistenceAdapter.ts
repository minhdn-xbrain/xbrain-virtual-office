import { getCatalogItemById } from '../config/itemCatalog';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import {
  claimDeskInWorld,
  releaseDeskInWorld,
  updateDeskSlotsInWorld,
} from '../engine/deskSystem';
import {
  applyPurchaseToProfile,
  consumeInventoryItem,
  evaluateGameReward,
  getInventoryQuantity,
  getLocalDateKey,
  getMiniGameLabelVi,
  grantCoinsToProfile,
  hasIdempotencyKey,
  mergeLeaderboardScore,
  normalizeDailyCaps,
  recordIdempotencyKey,
} from '../engine/economyEngine';
import { DEFAULT_GRAPHICS_QUALITY, isValidGraphicsQuality } from '../engine/graphicsSettings';
import {
  ACHIEVEMENT_DEFINITIONS,
  DAILY_QUEST_DEFINITIONS,
  evaluateUnlockedAchievements,
  getDailyHiddenObjects,
  incrementDailyQuestProgress,
  normalizeDailyQuestsAndHidden,
} from '../engine/livingOfficeEngine';
import type {
  AchievementId,
  DailyQuestId,
  DeskSlotId,
  EconomyCommandEnvelope,
  EconomyCommandResult,
  EquippedPetLoadout,
  GameResultProof,
  GraphicsQuality,
  OfficeWorldState,
  PlayerProfileState,
  SeasonalEventId,
} from '../types/v2';
import type { EconomyPersistenceAdapter } from './EconomyPersistenceAdapter';
import {
  PERSISTENCE_SCHEMA_VERSION,
  createDefaultOfficeWorldState,
  createDefaultPlayerProfile,
  createEphemeralGuestProfile,
} from './persistenceDefaults';
export { createDefaultOfficeWorldState, createDefaultPlayerProfile, createEphemeralGuestProfile } from './persistenceDefaults';

const STORAGE_VERSION = PERSISTENCE_SCHEMA_VERSION;
const PROFILE_STORAGE_PREFIX = `virtual_office_v2_profile_v${STORAGE_VERSION}_`;
const WORLD_STORAGE_KEY = `virtual_office_v2_world_v${STORAGE_VERSION}`;
const GRAPHICS_STORAGE_KEY = `virtual_office_v2_graphics_v${STORAGE_VERSION}`;

export interface LocalPersistenceAdapterOptions {
  supportsDemoNPCs?: boolean;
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

function createAuditEntry(
  actorId: string,
  action: string,
  detail: string,
  timestamp = Date.now(),
) {
  return {
    id: `audit-${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp,
    actorId,
    action,
    detail,
  };
}

function buildDeskOwnerRegistry(deskLayouts: OfficeWorldState['deskLayouts']): OfficeWorldState['deskOwners'] {
  return Object.fromEntries(
    Object.entries(deskLayouts).map(([deskId, layout]) => [
      deskId,
      { ownerId: layout.ownerId, ownerName: layout.ownerName },
    ]),
  );
}

export class LocalPersistenceAdapter implements EconomyPersistenceAdapter {
  public readonly mode = 'local-storage' as const;
  private readonly supportsDemoNPCs: boolean;
  private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  private readonly memoryFallback = new Map<string, string>();

  constructor(options?: LocalPersistenceAdapterOptions) {
    this.supportsDemoNPCs = options?.supportsDemoNPCs ?? true;
    this.storage = getSafeStorage(options?.storage);
  }

  private readRaw(key: string): string | null {
    if (this.storage) {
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
      } catch {
        // Quota or private-browsing error — memoryFallback still preserves session state
      }
    }
  }

  async loadPlayerProfile(playerId: string): Promise<PlayerProfileState> {
    if (playerId.startsWith('guest:')) {
      return createEphemeralGuestProfile(playerId);
    }
    const key = `${PROFILE_STORAGE_PREFIX}${playerId}`;
    const raw = this.readRaw(key);
    const now = Date.now();
    if (!raw) {
      const fresh = createDefaultPlayerProfile(playerId, now);
      this.writeRaw(key, JSON.stringify(fresh));
      return fresh;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<PlayerProfileState>;
      if (parsed.version !== STORAGE_VERSION || typeof parsed.walletBalance !== 'number') {
        const fresh = createDefaultPlayerProfile(playerId, now);
        this.writeRaw(key, JSON.stringify(fresh));
        return fresh;
      }
      const base = createDefaultPlayerProfile(playerId, now);
      const merged: PlayerProfileState = normalizeDailyQuestsAndHidden(
        {
          ...base,
          ...parsed,
          walletBalance: Math.max(0, Math.floor(parsed.walletBalance)),
          dailyCaps: normalizeDailyCaps(parsed.dailyCaps ?? base.dailyCaps, now),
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
      merged.unlockedAchievements = evaluateUnlockedAchievements(merged);
      return merged;
    } catch {
      const fresh = createDefaultPlayerProfile(playerId, now);
      this.writeRaw(key, JSON.stringify(fresh));
      return fresh;
    }
  }

  async loadOfficeWorldState(): Promise<OfficeWorldState> {
    const raw = this.readRaw(WORLD_STORAGE_KEY);
    const now = Date.now();
    if (!raw) {
      const fresh = createDefaultOfficeWorldState(this.supportsDemoNPCs, now);
      this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<OfficeWorldState>;
      if (parsed.version !== STORAGE_VERSION) {
        const fresh = createDefaultOfficeWorldState(this.supportsDemoNPCs, now);
        this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(fresh));
        return fresh;
      }
      const base = createDefaultOfficeWorldState(this.supportsDemoNPCs, now);
      return {
        ...base,
        ...parsed,
        deskLayouts: parsed.deskLayouts ?? {},
        deskOwners: parsed.deskOwners ?? buildDeskOwnerRegistry(parsed.deskLayouts ?? {}),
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
      const fresh = createDefaultOfficeWorldState(this.supportsDemoNPCs, now);
      this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
  }

  async saveOfficeWorldState(world: OfficeWorldState): Promise<void> {
    const normalized: OfficeWorldState = {
      ...world,
      deskOwners: buildDeskOwnerRegistry(world.deskLayouts),
      auditLogs: world.auditLogs.slice(-250),
    };
    this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(normalized));
  }

  loadGraphicsQuality(): GraphicsQuality {
    const raw = this.readRaw(GRAPHICS_STORAGE_KEY);
    return isValidGraphicsQuality(raw) ? raw : DEFAULT_GRAPHICS_QUALITY;
  }

  saveGraphicsQuality(quality: GraphicsQuality): void {
    this.writeRaw(GRAPHICS_STORAGE_KEY, quality);
  }

  private saveState(profile: PlayerProfileState, world: OfficeWorldState): void {
    const finalized: PlayerProfileState = {
      ...profile,
      unlockedAchievements: evaluateUnlockedAchievements(profile),
    };
    if (!finalized.playerId.startsWith('guest:')) {
      this.writeRaw(`${PROFILE_STORAGE_PREFIX}${finalized.playerId}`, JSON.stringify(finalized));
    }
    const normalizedWorld: OfficeWorldState = {
      ...world,
      deskOwners: buildDeskOwnerRegistry(world.deskLayouts),
      auditLogs: world.auditLogs.slice(-250),
    };
    this.writeRaw(WORLD_STORAGE_KEY, JSON.stringify(normalizedWorld));
  }

  async submitCommand<P = unknown>(
    command: EconomyCommandEnvelope<EconomyCommandEnvelope['type'], P>,
  ): Promise<EconomyCommandResult> {
    const now = command.clientTimestamp || Date.now();
    if (command.playerId.startsWith('guest:')) {
      const profile = createEphemeralGuestProfile(command.playerId, now);
      const world = await this.loadOfficeWorldState();
      return {
        ok: false,
        errorVi: 'Chế độ Khách không lưu ví, kho đồ, bàn làm việc hoặc phần thưởng OC.',
        profile,
        world,
      };
    }
    let profile = normalizeDailyQuestsAndHidden(
      await this.loadPlayerProfile(command.playerId),
      now,
    );
    let world = await this.loadOfficeWorldState();

    // Idempotency deduplication guard (mirrors Cloudflare D1 UNIQUE(idempotency_key))
    if (hasIdempotencyKey(profile, command.idempotencyKey)) {
      return {
        ok: true,
        deduplicated: true,
        coinsDelta: 0,
        profile,
        world,
      };
    }

    switch (command.type) {
      case 'PURCHASE_ITEM': {
        const { itemId } = command.payload as { itemId: string };
        const res = applyPurchaseToProfile(profile, itemId, command.idempotencyKey, now);
        if (!res.ok) {
          return { ok: false, errorVi: res.errorVi, profile, world };
        }
        profile = res.profile;
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return { ok: true, coinsDelta: res.coinsDelta, profile, world };
      }

      case 'SUBMIT_GAME_SCORE': {
        const { proof, playerName, cooldownMs } = command.payload as {
          proof: GameResultProof;
          playerName: string;
          cooldownMs?: number;
        };
        const normalizedCaps = normalizeDailyCaps(profile.dailyCaps, now);
        const evalRes = evaluateGameReward(normalizedCaps, proof, now, cooldownMs);

        const nextCaps = {
          ...normalizedCaps,
          gameCoinsEarned: normalizedCaps.gameCoinsEarned + evalRes.grantedOc,
          lastRewardAtByGame:
            evalRes.grantedOc > 0
              ? { ...normalizedCaps.lastRewardAtByGame, [proof.gameId]: now }
              : normalizedCaps.lastRewardAtByGame,
        };

        profile = {
          ...profile,
          dailyCaps: nextCaps,
          quests: incrementDailyQuestProgress(profile.quests, 'quest_arcade_play', 1),
          stats: {
            ...profile.stats,
            gamesPlayed: profile.stats.gamesPlayed + 1,
            gamesWon:
              proof.outcome === 'win' ? profile.stats.gamesWon + 1 : profile.stats.gamesWon,
          },
        };

        profile = grantCoinsToProfile(
          profile,
          evalRes.grantedOc,
          proof.gameId,
          `Thưởng ${getMiniGameLabelVi(proof.gameId)} (${proof.score} điểm)`,
          command.idempotencyKey,
          now,
        );

        const nextBoard = mergeLeaderboardScore(
          world.leaderboards[proof.gameId] ?? [],
          command.playerId,
          playerName,
          proof.score,
          now,
        );

        world = {
          ...world,
          leaderboards: {
            ...world.leaderboards,
            [proof.gameId]: nextBoard,
          },
          communityGoal: {
            ...world.communityGoal,
            currentCount: Math.min(
              world.communityGoal.targetCount,
              world.communityGoal.currentCount + 1,
            ),
          },
        };

        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return {
          ok: true,
          coinsDelta: evalRes.grantedOc,
          profile,
          world,
          meta: { rewardEvaluation: evalRes },
        };
      }

      case 'CLAIM_DESK': {
        const { deskId, playerName } = command.payload as { deskId: string; playerName: string };
        const claim = claimDeskInWorld(
          world.deskLayouts,
          OFFICE_MAP_DATA.desks,
          command.playerId,
          playerName,
          deskId,
          now,
        );
        if (!claim.ok || !claim.claimedDeskId) {
          return { ok: false, errorVi: claim.errorVi, profile, world };
        }
        world = {
          ...world,
          deskLayouts: claim.deskLayouts,
          deskOwners: buildDeskOwnerRegistry(claim.deskLayouts),
          auditLogs: [
            ...world.auditLogs,
            createAuditEntry(command.playerId, 'desk.claim', `Nhận bàn ${deskId} (${playerName})`, now),
          ].slice(-250),
        };
        profile = {
          ...profile,
          claimedDeskId: claim.claimedDeskId,
          quests: incrementDailyQuestProgress(profile.quests, 'quest_desk_decor', 1),
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world };
      }

      case 'RELEASE_DESK': {
        const { deskId } = (command.payload ?? {}) as { deskId?: string | null };
        const rel = releaseDeskInWorld(world.deskLayouts, command.playerId, deskId);
        world = {
          ...world,
          deskLayouts: rel.deskLayouts,
          deskOwners: buildDeskOwnerRegistry(rel.deskLayouts),
        };
        profile = {
          ...profile,
          claimedDeskId: null,
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world };
      }

      case 'SAVE_DESK_LAYOUT': {
        const { deskId, slots } = command.payload as {
          deskId: string;
          slots: Record<DeskSlotId, string | null>;
        };
        const ownedSet = new Set(profile.inventory.filter((i) => i.quantity > 0).map((i) => i.itemId));
        const res = updateDeskSlotsInWorld(
          world.deskLayouts,
          command.playerId,
          deskId,
          slots,
          ownedSet,
          now,
        );
        if (!res.ok) {
          return { ok: false, errorVi: res.errorVi, profile, world };
        }
        world = {
          ...world,
          deskLayouts: res.deskLayouts,
          communityGoal: {
            ...world.communityGoal,
            currentCount: Math.min(
              world.communityGoal.targetCount,
              world.communityGoal.currentCount + 1,
            ),
          },
        };
        profile = {
          ...profile,
          quests: incrementDailyQuestProgress(profile.quests, 'quest_desk_decor', 1),
          stats: {
            ...profile.stats,
            decorPlacedCount: Math.max(profile.stats.decorPlacedCount, res.placedCount),
          },
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world };
      }

      case 'EQUIP_PET': {
        const loadout = command.payload as EquippedPetLoadout | null;
        if (loadout !== null) {
          const petItem = getCatalogItemById(loadout.petId);
          if (!petItem || petItem.category !== 'pets') {
            return { ok: false, errorVi: 'Thú cưng không hợp lệ.', profile, world };
          }
          if (getInventoryQuantity(profile.inventory, loadout.petId) <= 0) {
            return { ok: false, errorVi: 'Bạn chưa sở hữu thú cưng này.', profile, world };
          }
          if (loadout.accessoryId) {
            const acc = getCatalogItemById(loadout.accessoryId);
            if (!acc || acc.category !== 'pet_accessory') {
              return { ok: false, errorVi: 'Phụ kiện thú cưng không hợp lệ.', profile, world };
            }
            if (getInventoryQuantity(profile.inventory, loadout.accessoryId) <= 0) {
              return { ok: false, errorVi: 'Bạn chưa sở hữu phụ kiện thú cưng này.', profile, world };
            }
          }
        }
        const cleanNickname = loadout
          ? (loadout.nickname.trim().slice(0, 18) || getCatalogItemById(loadout.petId)?.nameVi || 'Bạn nhỏ')
          : '';
        profile = {
          ...profile,
          equippedPet: loadout
            ? {
                petId: loadout.petId,
                accessoryId: loadout.accessoryId ?? null,
                nickname: cleanNickname,
              }
            : null,
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world };
      }

      case 'EQUIP_ITEM': {
        const { itemId } = command.payload as { itemId: string };
        const item = getCatalogItemById(itemId);
        if (!item) {
          return { ok: false, errorVi: 'Vật phẩm không tồn tại.', profile, world };
        }
        if (getInventoryQuantity(profile.inventory, itemId) <= 0) {
          return { ok: false, errorVi: 'Bạn chưa sở hữu vật phẩm này.', profile, world };
        }
        profile = {
          ...profile,
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world, meta: { equippedItem: item } };
      }

      case 'COLLECT_HIDDEN_OBJECT': {
        const { hiddenId } = command.payload as { hiddenId: string };
        const todayKey = getLocalDateKey(now);
        const spawns = getDailyHiddenObjects(todayKey);
        const target = spawns.find((s) => s.id === hiddenId);
        if (!target) {
          return { ok: false, errorVi: 'Vật phẩm ẩn không còn hiệu lực hôm nay.', profile, world };
        }
        if (profile.collectedHiddenIds.includes(hiddenId)) {
          return { ok: false, errorVi: 'Bạn đã thu thập vật phẩm này hôm nay rồi.', profile, world };
        }
        profile = {
          ...profile,
          collectedHiddenIdsDateKey: todayKey,
          collectedHiddenIds: [...profile.collectedHiddenIds, hiddenId],
          quests: incrementDailyQuestProgress(profile.quests, 'quest_office_detective', 1),
          stats: {
            ...profile.stats,
            hiddenObjectsFound: profile.stats.hiddenObjectsFound + 1,
          },
        };
        profile = grantCoinsToProfile(
          profile,
          target.rewardOc,
          'hidden_object',
          `Tìm thấy ${target.nameVi} (${target.zoneId})`,
          command.idempotencyKey,
          now,
        );
        world = {
          ...world,
          communityGoal: {
            ...world.communityGoal,
            currentCount: Math.min(
              world.communityGoal.targetCount,
              world.communityGoal.currentCount + 1,
            ),
          },
        };
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return {
          ok: true,
          coinsDelta: target.rewardOc,
          profile,
          world,
          meta: { hiddenObject: target },
        };
      }

      case 'CLAIM_QUEST': {
        const { questId } = command.payload as { questId: DailyQuestId };
        const def = DAILY_QUEST_DEFINITIONS.find((q) => q.id === questId);
        const prog = profile.quests[questId];
        if (!def || !prog) {
          return { ok: false, errorVi: 'Nhiệm vụ không tồn tại.', profile, world };
        }
        if (prog.claimed) {
          return { ok: false, errorVi: 'Bạn đã nhận thưởng nhiệm vụ này rồi.', profile, world };
        }
        if (prog.progress < def.target) {
          return { ok: false, errorVi: 'Bạn chưa hoàn thành mục tiêu nhiệm vụ.', profile, world };
        }
        profile = {
          ...profile,
          quests: {
            ...profile.quests,
            [questId]: { ...prog, claimed: true },
          },
        };
        profile = grantCoinsToProfile(
          profile,
          def.rewardOc,
          'daily_quest',
          `Hoàn thành nhiệm vụ: ${def.titleVi}`,
          command.idempotencyKey,
          now,
        );
        world = {
          ...world,
          communityGoal: {
            ...world.communityGoal,
            currentCount: Math.min(
              world.communityGoal.targetCount,
              world.communityGoal.currentCount + 2,
            ),
          },
        };
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return { ok: true, coinsDelta: def.rewardOc, profile, world };
      }

      case 'CLAIM_ACHIEVEMENT': {
        const { achievementId } = command.payload as { achievementId: AchievementId };
        const def = ACHIEVEMENT_DEFINITIONS.find((a) => a.id === achievementId);
        if (!def) {
          return { ok: false, errorVi: 'Thành tích không tồn tại.', profile, world };
        }
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        if (!profile.unlockedAchievements.includes(achievementId)) {
          return { ok: false, errorVi: 'Bạn chưa mở khóa thành tích này.', profile, world };
        }
        if (profile.claimedAchievements.includes(achievementId)) {
          return { ok: false, errorVi: 'Bạn đã nhận thưởng thành tích này rồi.', profile, world };
        }
        profile = {
          ...profile,
          claimedAchievements: [...profile.claimedAchievements, achievementId],
        };
        profile = grantCoinsToProfile(
          profile,
          def.rewardOc,
          'achievement',
          `Thành tích: ${def.titleVi}`,
          command.idempotencyKey,
          now,
        );
        this.saveState(profile, world);
        return { ok: true, coinsDelta: def.rewardOc, profile, world };
      }

      case 'EQUIP_BADGE': {
        const { achievementId } = command.payload as { achievementId: AchievementId | null };
        if (achievementId !== null) {
          profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
          if (!profile.unlockedAchievements.includes(achievementId)) {
            return { ok: false, errorVi: 'Bạn chưa mở khóa huy hiệu này.', profile, world };
          }
        }
        profile = {
          ...profile,
          activeBadgeId: achievementId,
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world };
      }

      case 'SEND_GIFT': {
        const { itemId, toPlayerId, toPlayerName } = command.payload as {
          itemId: string;
          toPlayerId: string;
          toPlayerName: string;
        };
        const item = getCatalogItemById(itemId);
        if (!item || item.category !== 'gift') {
          return { ok: false, errorVi: 'Vật phẩm này không phải quà tặng.', profile, world };
        }
        const consumed = consumeInventoryItem(profile.inventory, itemId, 1);
        if (!consumed.ok) {
          return { ok: false, errorVi: consumed.errorVi, profile, world };
        }
        const giftBonusOc = 10;
        profile = {
          ...profile,
          inventory: consumed.inventory,
          quests: incrementDailyQuestProgress(profile.quests, 'quest_friendly_colleague', 1),
          stats: {
            ...profile.stats,
            giftsSent: profile.stats.giftsSent + 1,
          },
        };
        profile = grantCoinsToProfile(
          profile,
          giftBonusOc,
          'gift_bonus',
          `Thưởng gắn kết: tặng ${item.nameVi} cho ${toPlayerName}`,
          command.idempotencyKey,
          now,
        );
        world = {
          ...world,
          communityGoal: {
            ...world.communityGoal,
            currentCount: Math.min(
              world.communityGoal.targetCount,
              world.communityGoal.currentCount + 2,
            ),
          },
        };
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return {
          ok: true,
          coinsDelta: giftBonusOc,
          profile,
          world,
          meta: { toPlayerId, toPlayerName, itemId, itemNameVi: item.nameVi },
        };
      }

      case 'SET_SEASONAL_EVENT': {
        const { eventId } = command.payload as { eventId: SeasonalEventId };
        world = {
          ...world,
          activeSeasonalEvent: eventId,
        };
        profile = {
          ...profile,
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world };
      }

      case 'CLAIM_COMMUNITY_GOAL': {
        if (world.communityGoal.claimedByPlayer) {
          return { ok: false, errorVi: 'Bạn đã nhận thưởng mục tiêu tuần này rồi.', profile, world };
        }
        if (world.communityGoal.currentCount < world.communityGoal.targetCount) {
          return { ok: false, errorVi: 'Mục tiêu cộng đồng tuần này chưa hoàn thành.', profile, world };
        }
        const bonus = world.communityGoal.bonusOc;
        world = {
          ...world,
          communityGoal: {
            ...world.communityGoal,
            claimedByPlayer: true,
          },
        };
        profile = grantCoinsToProfile(
          profile,
          bonus,
          'community_goal',
          'Thưởng hoàn thành Mục tiêu Cộng đồng tuần',
          command.idempotencyKey,
          now,
        );
        this.saveState(profile, world);
        return { ok: true, coinsDelta: bonus, profile, world };
      }

      case 'CLAIM_REWARD': {
        const { amount, source, labelVi } = command.payload as {
          amount: number;
          source: PlayerProfileState['transactions'][number]['source'];
          labelVi: string;
        };
        const safeAmount = Math.max(0, Math.floor(amount));
        profile = grantCoinsToProfile(
          profile,
          safeAmount,
          source,
          labelVi,
          command.idempotencyKey,
          now,
        );
        this.saveState(profile, world);
        return { ok: true, coinsDelta: safeAmount, profile, world };
      }

      case 'RECORD_ACTIVITY_EVENT': {
        const { kind } = command.payload as {
          kind: 'morning_start' | 'friendly' | 'overtime';
        };
        if (kind === 'morning_start') {
          profile = {
            ...profile,
            quests: incrementDailyQuestProgress(profile.quests, 'quest_morning_start', 1),
          };
        } else if (kind === 'friendly') {
          profile = {
            ...profile,
            quests: incrementDailyQuestProgress(profile.quests, 'quest_friendly_colleague', 1),
            stats: { ...profile.stats, wavesSent: profile.stats.wavesSent + 1 },
          };
        } else if (kind === 'overtime') {
          profile = {
            ...profile,
            stats: { ...profile.stats, overtimeMinutes: profile.stats.overtimeMinutes + 1 },
          };
        }
        profile = {
          ...profile,
          processedIdempotencyKeys: recordIdempotencyKey(
            profile.processedIdempotencyKeys,
            command.idempotencyKey,
          ),
        };
        profile.unlockedAchievements = evaluateUnlockedAchievements(profile);
        this.saveState(profile, world);
        return { ok: true, coinsDelta: 0, profile, world };
      }
    }
  }
}
