import { createMockOfficeNetwork } from './localNetwork';
import type { NetworkPort } from '../kernel/ports/NetworkPort';
import type { ActiveModalType } from '../kernel/types/world';
import { useMinigamesStore } from '../modules/activities/minigames';
import { useQuestsStore } from '../modules/activities/quests';
import {
  DESK_SLOT_IDS, DESK_SURFACE_Y, DESK_VARIANT_META, getDeskDisplayLabelVi, getDeskMatSpecForVariant,
  getDeskSlotWorldTransform, getDeskVariantForId, isClaimableA02Desk, resolveVisibleDefaultDeskProps, useCustomizationStore,
} from '../modules/customization';
import { connectIdentityNetwork, createIdentityPort, getPermissionDeniedReason, getWorldActionPermission, permissionEvaluator, useIdentityStore } from '../modules/identity';
import { getCatalogItemById } from '../modules/inventory';
import { configureSocialStore, syncChatChannel, useSocialStore } from '../modules/social';
import { useNotificationStore } from '../ui/hud/useNotificationStore';
import { audioManager } from '../world/engine/audioManager';
import { configureOfficeOverlay } from '../ui/overlay/useOfficeOverlayStore';
import { interactionCoordinator, triggerUnifiedContextualInteraction } from '../world/engine/interaction/officeInteractionRuntime';
import { configureInteractionPolicy } from '../world/engine/interaction/interactionPolicy';
import { configureRenderBindings } from '../world/store/renderBindings';
import { movementCoordinator } from '../world/engine/movement/MovementCoordinator';
import { clearAutoApproachRuntime, playerRuntime } from '../world/engine/playerRuntime';
import { useWorldProjection } from '../world/store/useWorldProjection';
import { useWorldStore } from '../world/store/useWorldStore';
import { configureWorldBindings } from '../world/store/worldBindings';
import { wireOfficeSession } from './officeSession';

let bootstrapped = false;

export function bootstrapOffice(network: NetworkPort = createMockOfficeNetwork()): void {
  if (bootstrapped) return;
  bootstrapped = true;
  wireOfficeSession();
  configureInteractionPolicy({
    getDeskDisplayLabelVi, getPermissionDeniedReason, getWorldActionPermission, isClaimableA02Desk, permissionEvaluator,
  });
  configureRenderBindings({
    getItemAppearance: getCatalogItemById,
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
      const permission = modal && modal in modalPermissions
        ? modalPermissions[modal as keyof typeof modalPermissions]
        : null;
      if (!permission || permissionEvaluator.hasPermission(currentUser(), permission)) return true;
      notify(getPermissionDeniedReason(permission), 'warning');
      return false;
    },
    onModalOpened() {
      clearAutoApproachRuntime();
      movementCoordinator.cancel('modal-open');
    },
  });

  configureWorldBindings({
    identity,
    cancelInteraction: () => interactionCoordinator.cancel(),
    triggerContextualInteraction: triggerUnifiedContextualInteraction,
    changeZone: syncChatChannel,
    getRemainingDailyHiddenObjects: useQuestsStore.getState().getRemainingDailyHiddenObjects,
    recordActivityEvent: (kind) => { void useQuestsStore.getState().recordActivityEvent(kind); },
    selectGame: useMinigamesStore.getState().setActiveGameTab,
    collectHiddenObject: (id) => { void useQuestsStore.getState().collectHiddenObject(id); },
    inspectDesk(deskId) {
      const layout = useCustomizationStore.getState().deskLayouts[deskId];
      notify(layout ? `Bàn ${deskId} thuộc sở hữu của ${layout.ownerName}.` : `Bàn ${deskId} hiện chưa có chủ.`, 'info');
    },
    triggerEmote: useSocialStore.getState().triggerEmote,
    notify,
  }, network);
  connectIdentityNetwork(network);
  configureSocialStore({
    network,
    canChat: (channel) => permissionEvaluator.canAccessChatChannel(currentUser(), channel),
    canEmote: () => permissionEvaluator.hasPermission(currentUser(), 'emote.use'),
    denyChat: (permission) => notify(getPermissionDeniedReason(permission), 'warning'),
    onChatOpen() {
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
    recordFriendlyActivity: () => { void useQuestsStore.getState().recordActivityEvent('friendly'); },
  });

  const projectIdentity = ({ avatarPresetId, clothingColorId, hasGlasses, hasHeadphones }: ReturnType<typeof useIdentityStore.getState>) => {
    useWorldProjection.setState({ avatarPresetId, clothingColorId, hasGlasses, hasHeadphones });
  };
  projectIdentity(useIdentityStore.getState());
  useIdentityStore.subscribe(projectIdentity);
  useSocialStore.subscribe(({ remotePlayers, chatOpen, activeEmote }) => {
    useWorldProjection.setState({ remotePlayers, chatOpen, activeEmote });
  });
}
