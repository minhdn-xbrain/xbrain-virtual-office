import { createOfficeNetwork } from './runtimeNetwork';
import type { NetworkPort } from '../kernel/ports/NetworkPort';
import type { ActiveModalType } from '../kernel/types/world';
import { useMinigamesStore } from '../modules/activities/minigames';
import { useQuestsStore } from '../modules/activities/quests';
import {
  avatarCosmeticAppearance,
  DESK_SLOT_IDS,
  DESK_SURFACE_Y,
  DESK_VARIANT_META,
  getDeskDisplayLabelVi,
  getDeskMatSpecForVariant,
  getDeskSlotWorldTransform,
  getDeskVariantForId,
  isClaimableA02Desk,
  resolveVisibleDefaultDeskProps,
  useCustomizationStore,
} from '../modules/customization';
import {
  connectIdentityNetwork,
  createIdentityPort,
  getPermissionDeniedReason,
  getWorldActionPermission,
  permissionEvaluator,
  useIdentityStore,
} from '../modules/identity';
import { getCatalogItemById, getItemDefinition, useInventoryStore } from '../modules/inventory';
import { configureSocialStore, syncChatChannel, useGiftsStore, useSocialStore } from '../modules/social';
import { useNotificationStore } from '../ui/hud/useNotificationStore';
import { audioManager } from '../world/engine/audioManager';
import { configureOfficeOverlay, useOfficeOverlayStore } from '../ui/overlay/useOfficeOverlayStore';
import {
  interactionCoordinator,
  triggerUnifiedContextualInteraction,
  useSelectedWorldItem,
} from '../world/engine/interaction/officeInteractionRuntime';
import { configureInteractionPolicy } from '../world/engine/interaction/interactionPolicy';
import { configureRenderBindings } from '../world/store/renderBindings';
import { movementCoordinator } from '../world/engine/movement/MovementCoordinator';
import { clearAutoApproachRuntime, playerRuntime } from '../world/engine/playerRuntime';
import { useBuildModeStore } from '../world/store/useBuildModeStore';
import { useWorldProjection } from '../world/store/useWorldProjection';
import { useWorldStore } from '../world/store/useWorldStore';
import { configureWorldBindings } from '../world/store/worldBindings';
import { recordLocalActivity, refreshOfficeSession, wireOfficeSession } from './officeSession';
import { officeBusinessTime } from './officeBusinessClock';
import { getLocalDateKey, getOfficeHour } from '../kernel/types/dateKeys';
import { canRunOfficeCommand, runtimeCommandPolicies } from './runtimeCommandPolicy';
import { runtimeMode } from './runtimeMode';

let bootstrapped = false;

export function bootstrapOffice(network: NetworkPort = createOfficeNetwork()): void {
  if (bootstrapped) return;
  bootstrapped = true;
  wireOfficeSession();
  configureInteractionPolicy({
    getDeskDisplayLabelVi,
    getPermissionDeniedReason,
    getWorldActionPermission,
    isClaimableA02Desk,
    permissionEvaluator,
  });
  configureRenderBindings({
    getItemAppearance: (id, version) => getItemDefinition(id, useInventoryStore.getState().catalogRevisions, version),
    deskSlotIds: DESK_SLOT_IDS,
    deskSurfaceY: DESK_SURFACE_Y,
    deskVariantMeta: DESK_VARIANT_META,
    getDeskMatSpecForVariant,
    getDeskSlotWorldTransform,
    getDeskVariantForId,
    resolveVisibleDefaultDeskProps,
  });

  const notify = useNotificationStore.getState().pushToast;
  const currentUser = () => useIdentityStore.getState().sessionUser;
  const identity = createIdentityPort(currentUser);
  const modalPermissions = {
    shop: 'shop.purchase',
    deskEditor: 'desk.claim',
    livingOffice: 'quest.claim',
    gameCenter: 'minigame.play',
    gomoku: 'minigame.play',
    adminConsole: 'admin.console.access',
  } satisfies Partial<Record<NonNullable<ActiveModalType>, string>>;

  configureOfficeOverlay({
    canOpenModal(modal) {
      const permission =
        modal && modal in modalPermissions ? modalPermissions[modal as keyof typeof modalPermissions] : null;
      if (!permission || permissionEvaluator.hasPermission(currentUser(), permission)) return true;
      notify(getPermissionDeniedReason(permission), 'warning');
      return false;
    },
    onModalOpened() {
      useBuildModeStore.getState().exitBuildMode();
      useSelectedWorldItem.setState({ id: null });
      clearAutoApproachRuntime();
      movementCoordinator.cancel('modal-open');
    },
  });

  const recordActivity = (kind: 'morning_start' | 'friendly' | 'overtime', eventId?: string) => {
    if (network.mode !== 'local-mock') return;
    const { now, timeZone } = officeBusinessTime();
    const id = kind === 'morning_start' ? getLocalDateKey(now, timeZone) : eventId;
    if (id) void recordLocalActivity(kind, id).catch(() => {});
  };
  let joinedAt = 0;
  let lastMinute = -1;
  let currentDate = '';
  let pendingDayRefresh: { date: string } | undefined;
  const resetDayRefresh = () => {
    currentDate = '';
    pendingDayRefresh = undefined;
  };
  useIdentityStore.subscribe((state, previous) => {
    if (state.sessionUser?.id !== previous.sessionUser?.id) resetDayRefresh();
  });
  useWorldStore.subscribe((state, previous) => {
    if (state.screen === previous.screen) return;
    joinedAt = state.screen === 'playing' ? officeBusinessTime().now : 0;
    lastMinute = -1;
    resetDayRefresh();
  });
  if (typeof window !== 'undefined')
    window.setInterval(() => {
      const user = currentUser();
      if (!joinedAt || !user) return;
      const { now, timeZone } = officeBusinessTime();
      const date = getLocalDateKey(now, timeZone);
      // Match the local persistence clock; Cloudflare dispatches scheduled campaigns independently.
      const wallNow = Date.now();
      const hasDueLocalCampaign =
        network.mode === 'local-mock' &&
        canRunOfficeCommand(user, 'MANAGE_GIFT_CAMPAIGN') &&
        useGiftsStore.getState().campaignSchedules.some((row) => row.status === 'scheduled' && row.at <= wallNow);
      if (!pendingDayRefresh && (date !== currentDate || hasDueLocalCampaign)) {
        const request = (pendingDayRefresh = { date });
        void refreshOfficeSession().then(
          () => {
            if (pendingDayRefresh !== request) return;
            currentDate = request.date;
            pendingDayRefresh = undefined;
          },
          () => {
            // Keep the previous date and projected schedules so the next tick can retry.
            if (pendingDayRefresh === request) pendingDayRefresh = undefined;
          },
        );
      }
      const minute = Math.floor(now / 60_000) - 1;
      const hour = getOfficeHour(minute * 60_000, timeZone);
      if (minute > lastMinute && joinedAt <= minute * 60_000 && (hour < 8 || hour >= 18)) {
        lastMinute = minute;
        recordActivity('overtime', String(minute));
      }
    }, 5_000);

  configureWorldBindings(
    {
      officeTime: officeBusinessTime,
      identity,
      cancelInteraction: () => interactionCoordinator.cancel(),
      triggerContextualInteraction: triggerUnifiedContextualInteraction,
      changeZone: syncChatChannel,
      getRemainingDailyHiddenObjects: () => {
        const policy = runtimeCommandPolicies.COLLECT_HIDDEN_OBJECT[runtimeMode];
        return policy === 'evidence-required' && canRunOfficeCommand(currentUser(), 'COLLECT_HIDDEN_OBJECT')
          ? useQuestsStore.getState().getRemainingDailyHiddenObjects()
          : [];
      },
      recordActivityEvent: recordActivity,
      selectGame: useMinigamesStore.getState().setActiveGameTab,
      async collectHiddenObject(id, interactionId) {
        const result = await useQuestsStore.getState().collectHiddenObject(id, undefined, interactionId);
        return { ok: result.ok, reasonVi: result.errorVi, notified: true };
      },
      inspectDesk(deskId) {
        const layout = useCustomizationStore.getState().deskLayouts[deskId];
        if (layout) useOfficeOverlayStore.getState().openDeskShowcase(deskId);
        else notify(`Bàn ${deskId} hiện chưa có chủ.`, 'info');
      },
      triggerEmote: useSocialStore.getState().triggerEmote,
      notify,
    },
    network,
  );
  connectIdentityNetwork(network);
  configureSocialStore({
    network,
    canChat: (channel) => permissionEvaluator.canAccessChatChannel(currentUser(), channel),
    canEmote: () => permissionEvaluator.hasPermission(currentUser(), 'emote.use'),
    denyChat: (permission) => notify(getPermissionDeniedReason(permission), 'warning'),
    onChatOpen() {
      useSelectedWorldItem.setState({ id: null });
      clearAutoApproachRuntime();
      movementCoordinator.cancel('chat-open');
    },
    faceCharacter(x, z) {
      const dx = x - playerRuntime.x;
      const dz = z - playerRuntime.z;
      if (Math.hypot(dx, dz) > 0.05) playerRuntime.rotationY = Math.atan2(dx, dz);
    },
    isPlaying: () => useWorldStore.getState().screen === 'playing',
    unlockAudio: () => audioManager.unlockFromUserGesture(),
    playWave: () => audioManager.playWave(),
    playChatSent: (id) => audioManager.playChatSent(id),
    playChatReceived: (id) => audioManager.playChatReceived(id),
    recordFriendlyActivity: (eventId) => recordActivity('friendly', eventId),
  });

  const projectIdentity = () => {
    const { avatarPresetId, clothingColorId, hasGlasses, hasHeadphones } = useIdentityStore.getState();
    const appearance = avatarCosmeticAppearance(useCustomizationStore.getState().avatarCosmetics, (id) =>
      getItemDefinition(id, useInventoryStore.getState().catalogRevisions),
    );
    useWorldProjection.setState({ avatarPresetId, clothingColorId, hasGlasses, hasHeadphones, ...appearance });
  };
  projectIdentity();
  useIdentityStore.subscribe(projectIdentity);
  useCustomizationStore.subscribe((current, previous) => {
    if (current.avatarCosmetics !== previous.avatarCosmetics) projectIdentity();
  });
  useSocialStore.subscribe(({ remotePlayers, chatOpen, activeEmote }) => {
    useWorldProjection.setState({ remotePlayers, chatOpen, activeEmote });
  });
}
