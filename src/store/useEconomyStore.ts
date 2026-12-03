import { create } from 'zustand';
import { getCatalogItemById } from '../config/itemCatalog';
import { audioManager } from '../engine/audioManager';
import { getLocalDateKey } from '../engine/economyEngine';
import { DEFAULT_GRAPHICS_QUALITY } from '../engine/graphicsSettings';
import { getDailyHiddenObjects } from '../engine/livingOfficeEngine';
import { canEditDesk, getPermissionDeniedReason, permissionEvaluator } from '../engine/auth/permissionPolicy';
import type { OwnershipContext, SessionUser } from '../engine/auth/authTypes';
import type { EconomyPersistenceAdapter } from '../persistence/EconomyPersistenceAdapter';
import { persistenceAdapter } from '../persistence/persistenceService';
import { createDefaultOfficeWorldState, createEphemeralGuestProfile } from '../persistence/persistenceDefaults';
import type {
  AchievementId,
  DailyQuestId,
  DeskSlotId,
  EconomyCommandEnvelope,
  EconomyCommandResult,
  EquippedPetLoadout,
  GameResultProof,
  GiftEventPayload,
  GraphicsQuality,
  HiddenObjectSpawn,
  MiniGameId,
  OfficeWorldState,
  PlayerProfileState,
  SeasonalEventId,
} from '../types/v2';

export interface V2ToastNotice {
  id: string;
  textVi: string;
  tone: 'success' | 'info' | 'warning';
  createdAt: number;
}

export interface GiftBurstNotice {
  id: string;
  toPlayerId: string;
  toPlayerName: string;
  itemNameVi: string;
  expiresAt: number;
}

let commandSeq = 0;
function makeIdempotencyKey(prefix: string): string {
  commandSeq += 1;
  return `${prefix}-${Date.now()}-${commandSeq}-${Math.random().toString(36).slice(2, 7)}`;
}

let giftBurstTimeoutId: number | null = null;
let cachedHiddenDateKey = '';
let cachedCollectedDateKey = '';
let cachedCollectedIdsRef: readonly string[] | null = null;
let cachedRemainingHidden: HiddenObjectSpawn[] = [];

const defaultAdapter = persistenceAdapter;

interface EconomyStoreState {
  adapter: EconomyPersistenceAdapter;
  hydrated: boolean;
  sessionUser: SessionUser | null;
  playerId: string;
  profile: PlayerProfileState;
  world: OfficeWorldState;
  graphicsQuality: GraphicsQuality;
  activeGameTab: MiniGameId | 'leaderboard';
  activeShopTab: 'shop' | 'inventory' | 'pets' | 'history';
  activeLivingTab: 'quests' | 'achievements' | 'events' | 'community';
  toasts: V2ToastNotice[];
  recentGiftBurst: GiftBurstNotice | null;

  hydrate: (sessionUser: SessionUser) => Promise<void>;
  clearSession: () => void;
  updateOfficeConfiguration: (guestAccessEnabled: boolean) => Promise<boolean>;
  broadcastAnnouncement: (message: string) => Promise<boolean>;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  setActiveGameTab: (tab: MiniGameId | 'leaderboard') => void;
  setActiveShopTab: (tab: 'shop' | 'inventory' | 'pets' | 'history') => void;
  setActiveLivingTab: (tab: 'quests' | 'achievements' | 'events' | 'community') => void;

  pushToast: (textVi: string, tone?: V2ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;

  purchaseItem: (itemId: string) => Promise<EconomyCommandResult>;
  submitGameResult: (
    proof: GameResultProof,
    playerName: string,
  ) => Promise<EconomyCommandResult>;
  claimDesk: (deskId: string, playerName: string) => Promise<EconomyCommandResult>;
  releaseDesk: () => Promise<EconomyCommandResult>;
  saveDeskLayout: (
    deskId: string,
    slots: Record<DeskSlotId, string | null>,
  ) => Promise<EconomyCommandResult>;
  equipPet: (loadout: EquippedPetLoadout | null) => Promise<EconomyCommandResult>;
  collectHiddenObject: (hiddenId: string) => Promise<EconomyCommandResult>;
  claimQuest: (questId: DailyQuestId) => Promise<EconomyCommandResult>;
  claimAchievement: (achievementId: AchievementId) => Promise<EconomyCommandResult>;
  equipBadge: (achievementId: AchievementId | null) => Promise<EconomyCommandResult>;
  sendGiftToColleague: (
    itemId: string,
    fromPlayerName: string,
    toPlayerId: string,
    toPlayerName: string,
  ) => Promise<{ result: EconomyCommandResult; giftPayload?: GiftEventPayload }>;
  setSeasonalEvent: (eventId: SeasonalEventId) => Promise<EconomyCommandResult>;
  claimCommunityGoal: () => Promise<EconomyCommandResult>;
  recordActivityEvent: (kind: 'morning_start' | 'friendly' | 'overtime') => Promise<void>;

  getRemainingDailyHiddenObjects: () => HiddenObjectSpawn[];
}

export const useEconomyStore = create<EconomyStoreState>((set, get) => ({
  adapter: defaultAdapter,
  hydrated: false,
  sessionUser: null,
  playerId: 'guest:uninitialized',
  profile: createEphemeralGuestProfile('guest:uninitialized'),
  world: createDefaultOfficeWorldState(true),
  graphicsQuality: defaultAdapter.loadGraphicsQuality() ?? DEFAULT_GRAPHICS_QUALITY,
  activeGameTab: 'gomoku',
  activeShopTab: 'shop',
  activeLivingTab: 'quests',
  toasts: [],
  recentGiftBurst: null,

  hydrate: async (sessionUser: SessionUser) => {
    const adapter = get().adapter;
    const [profile, world] = await Promise.all([
      sessionUser.accountType === 'guest'
        ? Promise.resolve(createEphemeralGuestProfile(sessionUser.id))
        : adapter.loadPlayerProfile(sessionUser.id),
      adapter.loadOfficeWorldState(),
    ]);
    const graphicsQuality = adapter.loadGraphicsQuality();
    set({
      hydrated: true,
      sessionUser,
      playerId: sessionUser.id,
      profile,
      world,
      graphicsQuality,
    });
  },

  clearSession: () => {
    const playerId = 'guest:logged-out';
    set({
      hydrated: false,
      sessionUser: null,
      playerId,
      profile: createEphemeralGuestProfile(playerId),
      toasts: [],
      recentGiftBurst: null,
    });
  },

  updateOfficeConfiguration: async (guestAccessEnabled: boolean) => {
    const { adapter, sessionUser, world } = get();
    if (!permissionEvaluator.hasPermission(sessionUser, 'admin.office.configure')) {
      const errorVi = getPermissionDeniedReason('admin.office.configure');
      get().pushToast(errorVi, 'warning');
      return false;
    }
    const now = Date.now();
    const nextWorld: OfficeWorldState = {
      ...world,
      guestAccessEnabled,
      auditLogs: [
        ...world.auditLogs,
        {
          id: `audit-${now}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: now,
          actorId: sessionUser?.id ?? 'unknown',
          action: 'admin.office.configure',
          detail: `Cập nhật quyền truy cập Khách: ${guestAccessEnabled ? 'bật' : 'tắt'}`,
        },
      ].slice(-250),
    };
    await adapter.saveOfficeWorldState(nextWorld);
    set({ world: nextWorld });
    get().pushToast('Đã lưu cấu hình văn phòng.', 'success');
    return true;
  },

  broadcastAnnouncement: async (message: string) => {
    const { adapter, sessionUser, world } = get();
    if (!permissionEvaluator.hasPermission(sessionUser, 'admin.announcement.broadcast')) {
      const errorVi = getPermissionDeniedReason('admin.announcement.broadcast');
      get().pushToast(errorVi, 'warning');
      return false;
    }
    const cleanMessage = message.trim().slice(0, 500);
    if (!cleanMessage) {
      get().pushToast('Vui lòng nhập nội dung thông báo.', 'warning');
      return false;
    }
    const now = Date.now();
    const nextWorld: OfficeWorldState = {
      ...world,
      announcementMessage: cleanMessage,
      auditLogs: [
        ...world.auditLogs,
        {
          id: `audit-${now}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: now,
          actorId: sessionUser?.id ?? 'unknown',
          action: 'admin.announcement.broadcast',
          detail: cleanMessage,
        },
      ].slice(-250),
    };
    await adapter.saveOfficeWorldState(nextWorld);
    set({ world: nextWorld });
    get().pushToast('Thông báo đã được phát tới toàn văn phòng.', 'success');
    return true;
  },

  setGraphicsQuality: (quality: GraphicsQuality) => {
    get().adapter.saveGraphicsQuality(quality);
    set({ graphicsQuality: quality });
    const labelMap: Record<GraphicsQuality, string> = {
      low: 'Thấp',
      medium: 'Trung bình',
      high: 'Cao',
    };
    get().pushToast(`Đã chuyển chất lượng đồ họa: ${labelMap[quality]}`, 'info');
  },

  setActiveGameTab: (tab) => set({ activeGameTab: tab }),
  setActiveShopTab: (tab) => set({ activeShopTab: tab }),
  setActiveLivingTab: (tab) => set({ activeLivingTab: tab }),

  pushToast: (textVi, tone = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const next: V2ToastNotice = { id, textVi, tone, createdAt: Date.now() };
    set((s) => ({ toasts: [...s.toasts.slice(-3), next] }));
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 4200);
    }
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  purchaseItem: async (itemId: string) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'shop.purchase')) {
      const errorVi = getPermissionDeniedReason('shop.purchase');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'PURCHASE_ITEM', { itemId: string }> = {
      idempotencyKey: makeIdempotencyKey('buy'),
      playerId,
      clientTimestamp: Date.now(),
      type: 'PURCHASE_ITEM',
      payload: { itemId },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playItemPickup();
      const item = getCatalogItemById(itemId);
      get().pushToast(`Đã mua ${item?.nameVi ?? itemId}!`, 'success');
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  submitGameResult: async (proof: GameResultProof, playerName: string) => {
    const user = get().sessionUser;
    if (!permissionEvaluator.hasPermission(user, 'minigame.play')) {
      const errorVi = getPermissionDeniedReason('minigame.play');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    if (!permissionEvaluator.hasPermission(user, 'economy.earn')) {
      get().pushToast('Chế độ Khách: chơi thử không lưu điểm OC', 'info');
      return {
        ok: true,
        coinsDelta: 0,
        profile: get().profile,
        world: get().world,
        meta: { guestPractice: true },
      };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'SUBMIT_GAME_SCORE', { proof: GameResultProof; playerName: string }> = {
      idempotencyKey: makeIdempotencyKey(`game-${proof.gameId}`),
      playerId,
      clientTimestamp: Date.now(),
      type: 'SUBMIT_GAME_SCORE',
      payload: { proof, playerName },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok && (res.coinsDelta ?? 0) > 0) {
      audioManager.playCoinEarned();
      get().pushToast(`+${res.coinsDelta} OC từ Trung tâm Game!`, 'success');
    }
    return res;
  },

  claimDesk: async (deskId: string, playerName: string) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'desk.claim')) {
      const errorVi = getPermissionDeniedReason('desk.claim');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'CLAIM_DESK', { deskId: string; playerName: string }> = {
      idempotencyKey: makeIdempotencyKey('claim-desk'),
      playerId,
      clientTimestamp: Date.now(),
      type: 'CLAIM_DESK',
      payload: { deskId, playerName },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playItemPlace();
      get().pushToast('Đã nhận bàn làm việc của riêng bạn!', 'success');
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  releaseDesk: async () => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'desk.claim')) {
      const errorVi = getPermissionDeniedReason('desk.claim');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId, profile } = get();
    const cmd: EconomyCommandEnvelope<'RELEASE_DESK', { deskId?: string | null }> = {
      idempotencyKey: makeIdempotencyKey('release-desk'),
      playerId,
      clientTimestamp: Date.now(),
      type: 'RELEASE_DESK',
      payload: { deskId: profile.claimedDeskId },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      get().pushToast('Đã trả lại bàn làm việc.', 'info');
    }
    return res;
  },

  saveDeskLayout: async (deskId: string, slots: Record<DeskSlotId, string | null>) => {
    const { sessionUser, world, adapter, playerId } = get();
    const ownership: OwnershipContext = {
      resourceType: 'desk',
      ownerId: world.deskLayouts[deskId]?.ownerId ?? null,
    };
    if (!canEditDesk(sessionUser, ownership.ownerId)) {
      const errorVi = getPermissionDeniedReason('desk.edit.own');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const cmd: EconomyCommandEnvelope<
      'SAVE_DESK_LAYOUT',
      { deskId: string; slots: Record<DeskSlotId, string | null> }
    > = {
      idempotencyKey: makeIdempotencyKey('save-desk'),
      playerId,
      clientTimestamp: Date.now(),
      type: 'SAVE_DESK_LAYOUT',
      payload: { deskId, slots },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playItemPlace();
      get().pushToast('Đã lưu trang trí bàn làm việc!', 'success');
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  equipPet: async (loadout: EquippedPetLoadout | null) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'pet.manage')) {
      const errorVi = getPermissionDeniedReason('pet.manage');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId, profile: prevProfile } = get();
    const prevPet = prevProfile.equippedPet;
    const cmd: EconomyCommandEnvelope<'EQUIP_PET', EquippedPetLoadout | null> = {
      idempotencyKey: makeIdempotencyKey('equip-pet'),
      playerId,
      clientTimestamp: Date.now(),
      type: 'EQUIP_PET',
      payload: loadout,
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playWave();
      let msg = 'Đã cất thú cưng vào kho.';
      if (loadout) {
        if (prevPet && prevPet.petId === loadout.petId && prevPet.accessoryId !== loadout.accessoryId) {
          msg = loadout.accessoryId
            ? `Đã đeo phụ kiện cho ${loadout.nickname}!`
            : `Đã tháo phụ kiện cho ${loadout.nickname}.`;
        } else {
          msg = `Đã dẫn ${loadout.nickname} đi cùng trong văn phòng!`;
        }
      }
      get().pushToast(msg, 'success');
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  collectHiddenObject: async (hiddenId: string) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'quest.claim')) {
      const errorVi = getPermissionDeniedReason('quest.claim');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'COLLECT_HIDDEN_OBJECT', { hiddenId: string }> = {
      idempotencyKey: makeIdempotencyKey(`hidden-${hiddenId}`),
      playerId,
      clientTimestamp: Date.now(),
      type: 'COLLECT_HIDDEN_OBJECT',
      payload: { hiddenId },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playHiddenCollect();
      const obj = res.meta?.hiddenObject as HiddenObjectSpawn | undefined;
      get().pushToast(
        `Tìm thấy ${obj?.nameVi ?? 'vật phẩm ẩn'} (+${res.coinsDelta ?? 25} OC)!`,
        'success',
      );
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  claimQuest: async (questId: DailyQuestId) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'quest.claim')) {
      const errorVi = getPermissionDeniedReason('quest.claim');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'CLAIM_QUEST', { questId: DailyQuestId }> = {
      idempotencyKey: makeIdempotencyKey(`quest-${questId}`),
      playerId,
      clientTimestamp: Date.now(),
      type: 'CLAIM_QUEST',
      payload: { questId },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playCoinEarned();
      get().pushToast(`Đã nhận thưởng nhiệm vụ (+${res.coinsDelta ?? 0} OC)!`, 'success');
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  claimAchievement: async (achievementId: AchievementId) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'quest.claim')) {
      const errorVi = getPermissionDeniedReason('quest.claim');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'CLAIM_ACHIEVEMENT', { achievementId: AchievementId }> = {
      idempotencyKey: makeIdempotencyKey(`ach-${achievementId}`),
      playerId,
      clientTimestamp: Date.now(),
      type: 'CLAIM_ACHIEVEMENT',
      payload: { achievementId },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playAchievementUnlock();
      get().pushToast(`Mở khóa thưởng thành tích (+${res.coinsDelta ?? 0} OC)!`, 'success');
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  equipBadge: async (achievementId: AchievementId | null) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'inventory.manage')) {
      const errorVi = getPermissionDeniedReason('inventory.manage');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'EQUIP_BADGE', { achievementId: AchievementId | null }> = {
      idempotencyKey: makeIdempotencyKey('badge'),
      playerId,
      clientTimestamp: Date.now(),
      type: 'EQUIP_BADGE',
      payload: { achievementId },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      get().pushToast(
        achievementId ? 'Đã gắn huy hiệu lên bảng tên!' : 'Đã gỡ huy hiệu.',
        'info',
      );
    }
    return res;
  },

  sendGiftToColleague: async (
    itemId: string,
    fromPlayerName: string,
    toPlayerId: string,
    toPlayerName: string,
  ) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'gift.send')) {
      const errorVi = getPermissionDeniedReason('gift.send');
      get().pushToast(errorVi, 'warning');
      return { result: { ok: false, errorVi, profile: get().profile, world: get().world } };
    }
    const { adapter, playerId } = get();
    const now = Date.now();
    const cmd: EconomyCommandEnvelope<
      'SEND_GIFT',
      { itemId: string; toPlayerId: string; toPlayerName: string }
    > = {
      idempotencyKey: makeIdempotencyKey(`gift-${toPlayerId}`),
      playerId,
      clientTimestamp: now,
      type: 'SEND_GIFT',
      payload: { itemId, toPlayerId, toPlayerName },
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playGiftSent();
      const item = getCatalogItemById(itemId);
      const itemNameVi = item?.nameVi ?? 'Quà tặng';
      const giftPayload: GiftEventPayload = {
        id: `gift-evt-${now}`,
        fromPlayerId: playerId,
        fromPlayerName,
        toPlayerId,
        toPlayerName,
        itemId,
        itemNameVi,
        createdAt: now,
      };
      const burst: GiftBurstNotice = {
        id: giftPayload.id,
        toPlayerId,
        toPlayerName,
        itemNameVi,
        expiresAt: now + 4500,
      };
      set({ recentGiftBurst: burst });
      if (typeof window !== 'undefined') {
        if (giftBurstTimeoutId !== null) {
          window.clearTimeout(giftBurstTimeoutId);
        }
        giftBurstTimeoutId = window.setTimeout(() => {
          set((s) => (s.recentGiftBurst?.id === burst.id ? { recentGiftBurst: null } : s));
          giftBurstTimeoutId = null;
        }, 4500);
      }
      get().pushToast(`Đã tặng ${itemNameVi} cho ${toPlayerName} (+${res.coinsDelta ?? 10} OC)!`, 'success');
      return { result: res, giftPayload };
    }
    if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return { result: res };
  },

  setSeasonalEvent: async (eventId: SeasonalEventId) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'admin.event.trigger')) {
      const errorVi = getPermissionDeniedReason('admin.event.trigger');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'SET_SEASONAL_EVENT', { eventId: SeasonalEventId }> = {
      idempotencyKey: makeIdempotencyKey(`season-${eventId}`),
      playerId,
      clientTimestamp: Date.now(),
      type: 'SET_SEASONAL_EVENT',
      payload: { eventId },
    };
    const res = await adapter.submitCommand(cmd);
    if (res.ok) {
      const user = get().sessionUser;
      const now = Date.now();
      const nextWorld: OfficeWorldState = {
        ...res.world,
        auditLogs: [
          ...res.world.auditLogs,
          {
            id: `audit-${now}-${Math.random().toString(36).slice(2, 8)}`,
            timestamp: now,
            actorId: user?.id ?? playerId,
            action: 'admin.event.trigger',
            detail: `Sự kiện được chuyển thành ${eventId}`,
          },
        ].slice(-250),
      };
      await adapter.saveOfficeWorldState(nextWorld);
      set({ profile: res.profile, world: nextWorld });
      audioManager.playWave();
      get().pushToast('Đã thay đổi không khí sự kiện văn phòng!', 'success');
    } else {
      set({ profile: res.profile, world: res.world });
    }
    return res.ok ? { ...res, world: get().world } : res;
  },

  claimCommunityGoal: async () => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'quest.claim')) {
      const errorVi = getPermissionDeniedReason('quest.claim');
      get().pushToast(errorVi, 'warning');
      return { ok: false, errorVi, profile: get().profile, world: get().world };
    }
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'CLAIM_COMMUNITY_GOAL', Record<string, never>> = {
      idempotencyKey: makeIdempotencyKey('community-goal'),
      playerId,
      clientTimestamp: Date.now(),
      type: 'CLAIM_COMMUNITY_GOAL',
      payload: {},
    };
    const res = await adapter.submitCommand(cmd);
    set({ profile: res.profile, world: res.world });
    if (res.ok) {
      audioManager.playAchievementUnlock();
      get().pushToast(`Nhận thưởng Mục tiêu Cộng đồng (+${res.coinsDelta ?? 0} OC)!`, 'success');
    } else if (res.errorVi) {
      get().pushToast(res.errorVi, 'warning');
    }
    return res;
  },

  recordActivityEvent: async (kind) => {
    if (!permissionEvaluator.hasPermission(get().sessionUser, 'economy.earn')) return;
    const { adapter, playerId } = get();
    const cmd: EconomyCommandEnvelope<'RECORD_ACTIVITY_EVENT', { kind: typeof kind }> = {
      idempotencyKey: makeIdempotencyKey(`act-${kind}`),
      playerId,
      clientTimestamp: Date.now(),
      type: 'RECORD_ACTIVITY_EVENT',
      payload: { kind },
    };
    const res = await adapter.submitCommand(cmd);
    if (res.ok) {
      set({ profile: res.profile, world: res.world });
    }
  },

  getRemainingDailyHiddenObjects: () => {
    const { profile } = get();
    const todayKey = getLocalDateKey();
    if (
      cachedHiddenDateKey === todayKey &&
      cachedCollectedDateKey === profile.collectedHiddenIdsDateKey &&
      cachedCollectedIdsRef === profile.collectedHiddenIds
    ) {
      return cachedRemainingHidden;
    }

    const all = getDailyHiddenObjects(todayKey);
    const remaining =
      profile.collectedHiddenIdsDateKey !== todayKey || profile.collectedHiddenIds.length === 0
        ? all
        : (() => {
            const collected = new Set(profile.collectedHiddenIds);
            return all.filter((o) => !collected.has(o.id));
          })();

    cachedHiddenDateKey = todayKey;
    cachedCollectedDateKey = profile.collectedHiddenIdsDateKey;
    cachedCollectedIdsRef = profile.collectedHiddenIds;
    cachedRemainingHidden = remaining;
    return remaining;
  },
}));
