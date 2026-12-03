import { create } from 'zustand';
import { ARCADE_STATIONS } from '../config/arcadeStations';
import { AVATAR_PRESETS, getAvatarPresetById } from '../config/avatars';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { audioManager } from '../engine/audioManager';
import { getPermissionDeniedReason, permissionEvaluator } from '../engine/auth/permissionPolicy';
import type { SessionUser } from '../engine/auth/authTypes';
import { authAdapter } from '../auth/authService';
import {
  getNextCameraMode,
  THIRD_PERSON_DEFAULT_DIST,
  THIRD_PERSON_MAX_DIST,
  THIRD_PERSON_MIN_DIST,
} from '../engine/cameraMath';
import { appendUniqueChatMessage, getChannelForZone } from '../engine/chatFilter';
import {
  computeSafeStandPosition,
  isWorkstationChair,
  resolveContextualInteraction,
  sanitizeChatMessage,
} from '../engine/interaction';
import { DEFAULT_LIGHTING_MODE, isDeskLampIlluminated } from '../engine/lighting';
import { findZoneAtPosition } from '../engine/movement';
import {
  clearAutoApproachRuntime,
  playerRuntime,
  resetPlayerRuntime,
} from '../engine/playerRuntime';
import { movementCoordinator } from '../engine/movement/MovementCoordinator';
import { inputManager } from '../engine/input/InputManager';
import {
  interactionCoordinator,
  triggerUnifiedContextualInteraction,
} from '../engine/interaction/officeInteractionRuntime';
import { MockNetworkAdapter } from '../network/MockNetworkAdapter';
import type { NetworkAdapter } from '../network/NetworkAdapter';
import { useEconomyStore } from './useEconomyStore';
import { overlayManager, useOverlayUiStore } from '../ui/OverlayManager';
import type {
  ActiveEmote,
  ActiveModalType,
  ActiveSpeechBubble,
  CameraMode,
  ChatChannel,
  ChatMessage,
  ContextualInteractionTarget,
  EmoteType,
  GameScreen,
  HeldItemType,
  LightingMode,
  NetworkPlayerSnapshot,
  PlayerActivityStatus,
  SnapSlotState,
  WorkingStatus,
  ZoneData,
  ZoneId,
} from '../types/game';

export const MIN_CAMERA_ZOOM = 20;
export const MAX_CAMERA_ZOOM = 76;
export const DEFAULT_CAMERA_ZOOM = 38;
export const SPEECH_BUBBLE_DURATION_MS = 6000;
export const EMOTE_DURATION_MS = 2600;

export const networkAdapter: NetworkAdapter = new MockNetworkAdapter();

let bubbleTimeoutId: number | null = null;
let emoteTimeoutId: number | null = null;

function createInitialSnapSlotStates(): Record<string, SnapSlotState> {
  const map: Record<string, SnapSlotState> = {};
  for (const slot of OFFICE_MAP_DATA.snapSlots) {
    map[slot.slotId] = {
      slotId: slot.slotId,
      currentItem: slot.initialItem,
      occupiedBy: slot.initialItem ? 'office-default' : null,
    };
  }
  return map;
}

function createInitialDeskLampStates(): Record<
  string,
  { isOn: boolean; manuallyToggled: boolean }
> {
  const map: Record<string, { isOn: boolean; manuallyToggled: boolean }> = {};
  for (const lamp of OFFICE_MAP_DATA.deskLamps) {
    map[lamp.id] = { isOn: lamp.defaultOn, manuallyToggled: false };
  }
  return map;
}

interface GameStoreState {
  screen: GameScreen;
  sessionUser: SessionUser | null;
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  hasGlasses: boolean;
  hasHeadphones: boolean;
  workingStatus: WorkingStatus;
  onlineCount: number;
  activityStatus: PlayerActivityStatus;
  currentZone: ZoneData | null;

  // Lighting & Audio
  lightingMode: LightingMode;
  audioEnabled: boolean;

  // Chair & World Interactions
  sittingChairId: string | null;
  nearbyChairId: string | null;
  occupiedChairs: Record<string, string>;
  heldItem: HeldItemType;
  snapSlotStates: Record<string, SnapSlotState>;
  deskLampStates: Record<string, { isOn: boolean; manuallyToggled: boolean }>;
  activeInteraction: ContextualInteractionTarget | null;
  activeModal: ActiveModalType;

  // HUD Overlays & Social
  profilePopoverOpen: boolean;
  zoneDropdownOpen: boolean;
  remotePlayers: NetworkPlayerSnapshot[];
  selectedCharacterId: string | null;

  // Chat system
  chatOpen: boolean;
  activeChatChannel: ChatChannel;
  chatMessages: ChatMessage[];
  speechBubble: ActiveSpeechBubble | null;

  // Emotes
  activeEmote: ActiveEmote | null;

  // Camera
  cameraMode: CameraMode;
  cameraZoom: number;
  thirdPersonDistance: number;

  // Actions
  setNickname: (name: string) => void;
  setAvatarPresetId: (id: string) => void;
  setClothingColorId: (id: string) => void;
  setHasGlasses: (enabled: boolean) => void;
  setHasHeadphones: (enabled: boolean) => void;
  setWorkingStatus: (status: WorkingStatus) => void;
  enterOffice: (overrideNickname?: string) => boolean;
  loginGuest: (displayName: string) => Promise<{ ok: true } | { ok: false; errorVi: string }>;
  loginEmployee: (username: string, password: string) => Promise<{ ok: true } | { ok: false; errorVi: string }>;
  restoreSession: () => Promise<boolean>;
  logout: () => Promise<void>;
  returnToWelcome: () => void;
  setActivityStatus: (status: PlayerActivityStatus) => void;
  setCurrentZone: (zone: ZoneData | null) => void;
  setNearbyChairId: (chairId: string | null) => void;
  setActiveInteraction: (target: ContextualInteractionTarget | null) => void;
  executeContextualInteraction: () => void;
  toggleSitChair: () => void;
  sitOnChairById: (chairId: string) => boolean;
  toggleDeskLamp: (lampId: string) => void;
  setLightingMode: (mode: LightingMode) => void;
  toggleAudio: () => void;
  setActiveModal: (modal: ActiveModalType) => void;
  closeActiveModal: () => void;
  setProfilePopoverOpen: (open: boolean) => void;
  setZoneDropdownOpen: (open: boolean) => void;
  selectCharacter: (id: string | null) => void;
  waveAtCharacter: (id: string) => void;
  approachCharacter: (id: string) => boolean;
  cancelAutoApproach: () => void;
  teleportToZone: (zoneId: ZoneId) => boolean;
  setChatOpen: (open: boolean) => void;
  setActiveChatChannel: (channel: ChatChannel) => void;
  sendChat: (rawText: string) => boolean;
  triggerEmote: (emote: EmoteType) => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleCameraMode: () => void;
  adjustCameraZoom: (delta: number) => void;
  adjustThirdPersonDistance: (delta: number) => void;
  resetCameraZoom: () => void;
  syncTransformToNetwork: (x: number, y: number, z: number, rotationY: number) => void;
  tickNetworkSimulation: (dt: number) => void;
}

const initialSpawnZone = findZoneAtPosition(
  OFFICE_MAP_DATA.spawnPoint.x,
  OFFICE_MAP_DATA.spawnPoint.z,
  OFFICE_MAP_DATA.zones,
);

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'title',
  sessionUser: null,
  nickname: '',
  avatarPresetId: AVATAR_PRESETS[0].id,
  clothingColorId: AVATAR_PRESETS[0].defaultShirtId,
  hasGlasses: AVATAR_PRESETS[0].hasGlasses,
  hasHeadphones: false,
  workingStatus: 'available',
  onlineCount: 1,
  activityStatus: 'idle',
  currentZone: initialSpawnZone,

  lightingMode: DEFAULT_LIGHTING_MODE,
  audioEnabled: true,

  sittingChairId: null,
  nearbyChairId: null,
  occupiedChairs: {},
  heldItem: null,
  snapSlotStates: createInitialSnapSlotStates(),
  deskLampStates: createInitialDeskLampStates(),
  activeInteraction: null,
  activeModal: null,

  profilePopoverOpen: false,
  zoneDropdownOpen: false,
  remotePlayers: [],
  selectedCharacterId: null,

  chatOpen: false,
  activeChatChannel: 'proximity',
  chatMessages: [
    {
      id: 'welcome-sys-1',
      senderId: 'system',
      senderName: 'Hệ thống',
      text: 'Chào mừng đến Virtual Office! (Chế độ Demo nội bộ — chat khu mở trong phạm vi ~7m)',
      timestamp: Date.now(),
      isSystem: true,
      channel: 'proximity',
    },
  ],
  speechBubble: null,

  activeEmote: null,

  cameraMode: 'isometric',
  cameraZoom: DEFAULT_CAMERA_ZOOM,
  thirdPersonDistance: THIRD_PERSON_DEFAULT_DIST,

  setNickname: (name) => set({ nickname: name.slice(0, 24) }),

  setAvatarPresetId: (id) => {
    const preset = getAvatarPresetById(id);
    set({
      avatarPresetId: id,
      clothingColorId: preset.defaultShirtId,
      hasGlasses: preset.hasGlasses,
    });
    networkAdapter.updateLocalProfile?.({
      avatarPresetId: id,
      clothingColorId: preset.defaultShirtId,
      hasGlasses: preset.hasGlasses,
    });
  },

  setClothingColorId: (id) => {
    set({ clothingColorId: id });
    networkAdapter.updateLocalProfile?.({ clothingColorId: id });
  },

  setHasGlasses: (enabled) => {
    set({ hasGlasses: enabled });
    networkAdapter.updateLocalProfile?.({ hasGlasses: enabled });
  },

  setHasHeadphones: (enabled) => {
    set({ hasHeadphones: enabled });
    networkAdapter.updateLocalProfile?.({ hasHeadphones: enabled });
  },

  setWorkingStatus: (status) => {
    set({ workingStatus: status });
    networkAdapter.updateLocalProfile?.({ workingStatus: status });
  },

  enterOffice: (overrideNickname) => {
    const state = get();
    const sessionUser = state.sessionUser;
    const trimmed = (overrideNickname ?? sessionUser?.displayName ?? state.nickname).trim().slice(0, 24);
    if (!trimmed || !sessionUser) return false;

    audioManager.unlockFromUserGesture();
    resetPlayerRuntime();

    void networkAdapter.connect(
      {
        playerId: sessionUser.id,
        nickname: trimmed,
        avatarPresetId: state.avatarPresetId,
        clothingColorId: state.clothingColorId,
        spawnX: OFFICE_MAP_DATA.spawnPoint.x,
        spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
        spawnYaw: OFFICE_MAP_DATA.spawnPoint.rotationY,
        workingStatus: state.workingStatus,
        hasGlasses: state.hasGlasses,
        hasHeadphones: state.hasHeadphones,
      },
      {
        onOnlineCountChange: (count) => set({ onlineCount: Math.max(1, count) }),
        onChairOccupancyChange: (occupied) => set({ occupiedChairs: occupied }),
        onRemotePlayersChange: (players) => set({ remotePlayers: players }),
        onChatMessage: (msg) => {
          if (msg.senderId !== networkAdapter.localPlayerId && !msg.isSystem) {
            audioManager.playChatReceived(msg.id);
          }
          set((prev) => ({
            chatMessages: appendUniqueChatMessage(prev.chatMessages, msg, 45),
          }));
        },
      },
    );

    void useEconomyStore.getState().hydrate(sessionUser);

    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'playing';
      document.body.dataset.cameraMode = 'isometric';
      document.body.dataset.lightingMode = state.lightingMode;
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }

    set({
      nickname: trimmed,
      sessionUser: { ...sessionUser, displayName: trimmed },
      screen: 'playing',
      activityStatus: 'idle',
      sittingChairId: null,
      nearbyChairId: null,
      heldItem: null,
      snapSlotStates: createInitialSnapSlotStates(),
      deskLampStates: createInitialDeskLampStates(),
      activeInteraction: null,
      activeModal: null,
      profilePopoverOpen: false,
      zoneDropdownOpen: false,
      selectedCharacterId: null,
      currentZone: initialSpawnZone,
      activeChatChannel: 'proximity',
      chatOpen: false,
      cameraMode: 'isometric',
    });
    return true;
  },

  loginGuest: async (displayName) => {
    const world = await useEconomyStore.getState().adapter.loadOfficeWorldState();
    if (!world.guestAccessEnabled) {
      return { ok: false, errorVi: 'Quyền truy cập Khách hiện đang tạm tắt. Vui lòng đăng nhập bằng tài khoản Nhân viên.' };
    }
    const state = get();
    const result = await authAdapter.createGuestSession(
      displayName,
      state.avatarPresetId,
      state.clothingColorId,
    );
    if (!result.ok) return result;
    set({
      sessionUser: result.user,
      nickname: result.user.displayName,
      avatarPresetId: result.user.avatarPresetId,
      clothingColorId: result.user.clothingColorId,
    });
    return get().enterOffice() ? { ok: true } : { ok: false, errorVi: 'Không thể vào văn phòng. Vui lòng thử lại.' };
  },

  loginEmployee: async (username, password) => {
    const state = get();
    const result = await authAdapter.authenticateEmployee(
      username,
      password,
      state.avatarPresetId,
      state.clothingColorId,
    );
    if (!result.ok) return result;
    set({
      sessionUser: result.user,
      nickname: result.user.displayName,
      avatarPresetId: result.user.avatarPresetId,
      clothingColorId: result.user.clothingColorId,
    });
    return get().enterOffice() ? { ok: true } : { ok: false, errorVi: 'Không thể vào văn phòng. Vui lòng thử lại.' };
  },

  restoreSession: async () => {
    const user = await authAdapter.getCurrentSession();
    if (!user) return false;
    set({
      sessionUser: user,
      nickname: user.displayName,
      avatarPresetId: user.avatarPresetId,
      clothingColorId: user.clothingColorId,
    });
    return get().enterOffice();
  },

  logout: async () => {
    const state = get();
    if (state.sittingChairId) networkAdapter.releaseChair(state.sittingChairId);
    inputManager.clearHeldKeys();
    overlayManager.clearAll();
    useOverlayUiStore.getState().closeAllUiPopovers();
    networkAdapter.disconnect();
    clearAutoApproachRuntime();
    movementCoordinator.cancel('explicit');
    interactionCoordinator.cancel();
    resetPlayerRuntime();
    await authAdapter.logout();
    useEconomyStore.getState().clearSession();
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'title';
      document.body.dataset.cameraMode = 'isometric';
    }
    set({
      screen: 'title',
      sessionUser: null,
      nickname: '',
      sittingChairId: null,
      nearbyChairId: null,
      heldItem: null,
      activeInteraction: null,
      activeModal: null,
      profilePopoverOpen: false,
      zoneDropdownOpen: false,
      selectedCharacterId: null,
      remotePlayers: [],
      chatOpen: false,
      chatMessages: [
        {
          id: `welcome-sys-${Date.now()}`,
          senderId: 'system',
          senderName: 'Hệ thống',
          text: 'Đã đăng xuất. Chọn tài khoản để tiếp tục.',
          timestamp: Date.now(),
          isSystem: true,
          channel: 'proximity',
        },
      ],
      speechBubble: null,
      activeEmote: null,
      cameraMode: 'isometric',
      occupiedChairs: {},
      activeChatChannel: 'proximity',
      onlineCount: 1,
      activityStatus: 'idle',
      currentZone: initialSpawnZone,
      snapSlotStates: createInitialSnapSlotStates(),
      deskLampStates: createInitialDeskLampStates(),
    });
  },

  returnToWelcome: () => {
    void get().logout();
  },

  setActivityStatus: (status) => {
    if (get().activityStatus !== status) {
      set({ activityStatus: status });
    }
  },

  setCurrentZone: (zone) => {
    const prev = get().currentZone;
    if (prev?.id !== zone?.id) {
      const requestedChannel: ChatChannel = getChannelForZone(zone?.id ?? null);
      const nextChannel: ChatChannel = permissionEvaluator.canAccessChatChannel(get().sessionUser, requestedChannel)
        ? requestedChannel
        : 'proximity';
      const channelChanged = get().activeChatChannel !== nextChannel;
      set({
        currentZone: zone,
        ...(channelChanged ? { activeChatChannel: nextChannel } : {}),
      });
      if (channelChanged) {
        networkAdapter.setChatChannel?.(nextChannel);
      }
    }
  },

  setNearbyChairId: (chairId) => {
    if (get().nearbyChairId !== chairId) {
      set({ nearbyChairId: chairId });
    }
  },

  setActiveInteraction: (target) => {
    const prev = get().activeInteraction;
    if (
      prev?.type === target?.type &&
      prev?.targetId === target?.targetId &&
      prev?.hintVi === target?.hintVi
    ) {
      return;
    }
    set({ activeInteraction: target });
  },

  executeContextualInteraction: () => {
    const state = get();
    if (state.screen !== 'playing' || state.activeModal !== null || state.chatOpen) return;
    triggerUnifiedContextualInteraction();
  },

  sitOnChairById: (chairId) => {
    const state = get();
    if (state.screen !== 'playing') return false;
    const targetChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === chairId);
    if (!targetChair) return false;

    if (state.sittingChairId && state.sittingChairId !== chairId) {
      networkAdapter.releaseChair(state.sittingChairId);
    }

    const granted = networkAdapter.requestSitChair(targetChair.id);
    if (!granted) return false;

    clearAutoApproachRuntime();
    movementCoordinator.cancel('sit');
    playerRuntime.x = targetChair.x;
    playerRuntime.z = targetChair.z;
    playerRuntime.rotationY = targetChair.facingYaw;
    playerRuntime.sitting = true;
    playerRuntime.seatY = targetChair.seatY;
    playerRuntime.isTyping = isWorkstationChair(
      targetChair,
      state.snapSlotStates,
      OFFICE_MAP_DATA.desks,
    );
    playerRuntime.isMoving = false;
    playerRuntime.speed = 0;

    audioManager.playChairSit();
    set({
      sittingChairId: targetChair.id,
      activityStatus: 'sitting',
    });
    void useEconomyStore.getState().recordActivityEvent('morning_start');
    return true;
  },

  toggleSitChair: () => {
    const state = get();
    if (state.screen !== 'playing') return;

    audioManager.unlockFromUserGesture();

    // Stand up if currently sitting
    if (state.sittingChairId) {
      const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === state.sittingChairId);
      networkAdapter.releaseChair(state.sittingChairId);

      if (chair) {
        const standPos = computeSafeStandPosition(chair, OFFICE_MAP_DATA);
        playerRuntime.x = standPos.x;
        playerRuntime.z = standPos.z;
      }

      playerRuntime.sitting = false;
      playerRuntime.isTyping = false;
      playerRuntime.seatY = 0;
      playerRuntime.y = 0;

      audioManager.playChairStand();
      set({
        sittingChairId: null,
        activityStatus: 'idle',
      });
      return;
    }

    // Sit on nearby chair
    const targetChairId =
      state.activeInteraction?.type === 'SitOnChair'
        ? state.activeInteraction.targetId
        : state.nearbyChairId;
    if (!targetChairId) return;
    state.sitOnChairById(targetChairId);
  },

  toggleDeskLamp: (lampId) => {
    const state = get();
    const lampDef = OFFICE_MAP_DATA.deskLamps.find((l) => l.id === lampId);
    if (!lampDef) return;
    const prev = state.deskLampStates[lampId] ?? {
      isOn: lampDef.defaultOn,
      manuallyToggled: false,
    };
    const currentlyLit = isDeskLampIlluminated(
      prev.isOn,
      state.lightingMode,
      prev.manuallyToggled,
    );
    const nextOn = !currentlyLit;
    audioManager.playLampToggle(nextOn);
    set({
      deskLampStates: {
        ...state.deskLampStates,
        [lampId]: { isOn: nextOn, manuallyToggled: true },
      },
    });
  },

  setLightingMode: (mode) => {
    if (get().lightingMode === mode) return;
    set({ lightingMode: mode });
    if (mode === 'overtime') {
      void useEconomyStore.getState().recordActivityEvent('overtime');
    }
    if (typeof document !== 'undefined') {
      document.body.dataset.lightingMode = mode;
    }
  },

  toggleAudio: () => {
    audioManager.unlockFromUserGesture();
    const next = audioManager.toggleEnabled();
    set({ audioEnabled: next });
  },

  setActiveModal: (modal) => {
    const user = get().sessionUser;
    const requiredPermission = modal === 'shop'
      ? 'shop.purchase'
      : modal === 'deskEditor'
        ? 'desk.claim'
        : modal === 'livingOffice'
          ? 'quest.claim'
          : modal === 'gameCenter' || modal === 'gomoku'
            ? 'minigame.play'
            : modal === 'adminConsole'
              ? 'admin.console.access'
              : null;
    if (requiredPermission && !permissionEvaluator.hasPermission(user, requiredPermission)) {
      useEconomyStore.getState().pushToast(getPermissionDeniedReason(requiredPermission), 'warning');
      return;
    }
    if (modal !== null) {
      clearAutoApproachRuntime();
      movementCoordinator.cancel('modal-open');
    }
    set({
      activeModal: modal,
      ...(modal !== null
        ? { profilePopoverOpen: false, zoneDropdownOpen: false, selectedCharacterId: null }
        : {}),
    });
  },

  closeActiveModal: () => set({ activeModal: null }),

  setProfilePopoverOpen: (open) =>
    set({
      profilePopoverOpen: open,
      ...(open ? { zoneDropdownOpen: false, selectedCharacterId: null } : {}),
    }),

  setZoneDropdownOpen: (open) =>
    set({
      zoneDropdownOpen: open,
      ...(open ? { profilePopoverOpen: false, selectedCharacterId: null } : {}),
    }),

  selectCharacter: (id) =>
    set({
      selectedCharacterId: id,
      ...(id ? { profilePopoverOpen: false, zoneDropdownOpen: false } : {}),
    }),

  waveAtCharacter: (id) => {
    const state = get();
    const target = state.remotePlayers.find((p) => p.id === id);
    if (!target) return;
    audioManager.unlockFromUserGesture();
    const dx = target.x - playerRuntime.x;
    const dz = target.z - playerRuntime.z;
    if (Math.hypot(dx, dz) > 0.05) {
      playerRuntime.rotationY = Math.atan2(dx, dz);
    }
    audioManager.playWave();
    state.triggerEmote('wave');
  },

  approachCharacter: (id) => {
    const state = get();
    if (state.screen !== 'playing' || state.activeModal !== null || state.chatOpen) {
      return false;
    }
    const target = state.remotePlayers.find((p) => p.id === id);
    if (!target) return false;

    // Stand up first if currently seated
    if (state.sittingChairId) {
      const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === state.sittingChairId);
      networkAdapter.releaseChair(state.sittingChairId);
      if (chair) {
        const standPos = computeSafeStandPosition(chair, OFFICE_MAP_DATA);
        playerRuntime.x = standPos.x;
        playerRuntime.z = standPos.z;
      }
      playerRuntime.sitting = false;
      playerRuntime.isTyping = false;
      playerRuntime.seatY = 0;
      playerRuntime.y = 0;
      set({ sittingChairId: null, activityStatus: 'idle' });
    }

    const res = movementCoordinator.approachTarget(
      playerRuntime.x,
      playerRuntime.z,
      `npc:${target.id}`,
      target.x,
      target.z,
      OFFICE_MAP_DATA,
    );
    if (!res.ok) return false;

    playerRuntime.autoApproachActive = true;
    playerRuntime.autoApproachTargetId = target.id;
    playerRuntime.autoApproachFaceX = target.x;
    playerRuntime.autoApproachFaceZ = target.z;
    return true;
  },

  cancelAutoApproach: () => {
    clearAutoApproachRuntime();
    movementCoordinator.cancel('explicit');
    interactionCoordinator.cancel();
  },

  teleportToZone: (zoneId) => {
    const state = get();
    if (state.screen !== 'playing' || !permissionEvaluator.hasPermission(state.sessionUser, 'world.move')) return false;
    const anchor = OFFICE_MAP_DATA.zoneAnchors.find((a) => a.zoneId === zoneId);
    const zone = OFFICE_MAP_DATA.zones.find((z) => z.id === zoneId) ?? null;
    if (!anchor || !zone) return false;

    // 1. Release chair & stand up if currently seated
    if (state.sittingChairId) {
      networkAdapter.releaseChair(state.sittingChairId);
      playerRuntime.sitting = false;
      playerRuntime.isTyping = false;
      playerRuntime.seatY = 0;
      playerRuntime.y = 0;
    }

    // 2. Cancel active auto-approach / click-to-walk & velocities
    clearAutoApproachRuntime();
    movementCoordinator.cancel('teleport');
    interactionCoordinator.cancel();
    playerRuntime.vx = 0;
    playerRuntime.vz = 0;
    playerRuntime.isMoving = false;
    playerRuntime.speed = 0;

    // 3. Move player cleanly to safe anchor while preserving heldItem
    playerRuntime.x = anchor.x;
    playerRuntime.z = anchor.z;
    playerRuntime.rotationY = anchor.rotationY;

    networkAdapter.updateLocalTransform(anchor.x, 0, anchor.z, anchor.rotationY);
    const requestedChannel: ChatChannel = zoneId === 'A03' ? 'meeting:A03' : 'proximity';
    const nextChannel: ChatChannel = permissionEvaluator.canAccessChatChannel(state.sessionUser, requestedChannel)
      ? requestedChannel
      : 'proximity';
    networkAdapter.setChatChannel?.(nextChannel);

    const nextOccupied = { ...state.occupiedChairs };
    if (state.sittingChairId) {
      delete nextOccupied[state.sittingChairId];
    }

    const immediateInteraction = resolveContextualInteraction({
      playerX: anchor.x,
      playerZ: anchor.z,
      sittingChairId: null,
      heldItem: state.heldItem,
      activeModal: state.activeModal,
      chatOpen: state.chatOpen,
      inputFocused: false,
      chairs: OFFICE_MAP_DATA.chairs,
      occupiedChairIds: new Set(Object.keys(nextOccupied)),
      snapSlots: OFFICE_MAP_DATA.snapSlots,
      snapSlotStates: state.snapSlotStates,
      deskLamps: OFFICE_MAP_DATA.deskLamps,
      deskLampStates: state.deskLampStates,
      interactables: OFFICE_MAP_DATA.interactables,
      arcadeStations: ARCADE_STATIONS,
      hiddenObjects: useEconomyStore.getState().getRemainingDailyHiddenObjects(),
      lightingMode: state.lightingMode,
    });

    set({
      sittingChairId: null,
      nearbyChairId: null,
      occupiedChairs: nextOccupied,
      activeInteraction: immediateInteraction,
      activityStatus: 'idle',
      currentZone: zone,
      activeChatChannel: nextChannel,
      zoneDropdownOpen: false,
    });
    return true;
  },

  setChatOpen: (open) => {
    if (open) {
      clearAutoApproachRuntime();
      movementCoordinator.cancel('chat-open');
    }
    set({ chatOpen: open });
  },

  setActiveChatChannel: (channel) => {
    if (!permissionEvaluator.canAccessChatChannel(get().sessionUser, channel)) {
      const permission = channel === 'meeting:A03' ? 'chat.meeting' : 'chat.public';
      useEconomyStore.getState().pushToast(getPermissionDeniedReason(permission), 'warning');
      return;
    }
    if (get().activeChatChannel === channel) return;
    networkAdapter.setChatChannel?.(channel);
    set({ activeChatChannel: channel });
  },

  sendChat: (rawText) => {
    const clean = sanitizeChatMessage(rawText, 140);
    if (!clean) return false;

    audioManager.unlockFromUserGesture();
    const channel = get().activeChatChannel;
    if (!permissionEvaluator.canAccessChatChannel(get().sessionUser, channel)) {
      const permission = channel === 'meeting:A03' ? 'chat.meeting' : 'chat.public';
      useEconomyStore.getState().pushToast(getPermissionDeniedReason(permission), 'warning');
      return false;
    }
    const msg = networkAdapter.sendChatMessage(clean, channel);
    if (!msg) return false;

    audioManager.playChatSent(msg.id);

    const now = Date.now();
    const bubble: ActiveSpeechBubble = {
      id: msg.id,
      text: msg.text,
      expiresAt: now + SPEECH_BUBBLE_DURATION_MS,
    };

    if (bubbleTimeoutId !== null) {
      window.clearTimeout(bubbleTimeoutId);
    }
    bubbleTimeoutId = window.setTimeout(() => {
      set((prev) =>
        prev.speechBubble?.id === bubble.id ? { speechBubble: null } : prev,
      );
      bubbleTimeoutId = null;
    }, SPEECH_BUBBLE_DURATION_MS);

    set({ speechBubble: bubble });
    void useEconomyStore.getState().recordActivityEvent('friendly');
    return true;
  },

  triggerEmote: (emote) => {
    if (get().screen !== 'playing' || !permissionEvaluator.hasPermission(get().sessionUser, 'emote.use')) return;
    audioManager.unlockFromUserGesture();
    networkAdapter.triggerEmote(emote);

    const now = Date.now();
    const nextEmote: ActiveEmote = {
      type: emote,
      startedAt: now,
      expiresAt: now + EMOTE_DURATION_MS,
    };

    if (emoteTimeoutId !== null) {
      window.clearTimeout(emoteTimeoutId);
    }
    emoteTimeoutId = window.setTimeout(() => {
      set((prev) =>
        prev.activeEmote?.startedAt === nextEmote.startedAt
          ? { activeEmote: null }
          : prev,
      );
      emoteTimeoutId = null;
    }, EMOTE_DURATION_MS);

    set({ activeEmote: nextEmote });
    if (emote === 'wave') {
      void useEconomyStore.getState().recordActivityEvent('friendly');
    }
  },

  setCameraMode: (mode) => {
    if (get().cameraMode === mode) return;
    set({ cameraMode: mode });
    if (typeof document !== 'undefined') {
      document.body.dataset.cameraMode = mode;
    }
  },

  cycleCameraMode: () => {
    const state = get();
    if (state.screen !== 'playing' || state.activeModal !== null) return;
    const next = getNextCameraMode(state.cameraMode);
    set({ cameraMode: next });
    if (typeof document !== 'undefined') {
      document.body.dataset.cameraMode = next;
    }
  },

  adjustCameraZoom: (delta) => {
    set((prev) => ({
      cameraZoom: Math.max(
        MIN_CAMERA_ZOOM,
        Math.min(MAX_CAMERA_ZOOM, prev.cameraZoom + delta),
      ),
    }));
  },

  adjustThirdPersonDistance: (delta) => {
    set((prev) => ({
      thirdPersonDistance: Math.max(
        THIRD_PERSON_MIN_DIST,
        Math.min(THIRD_PERSON_MAX_DIST, prev.thirdPersonDistance + delta),
      ),
    }));
  },

  resetCameraZoom: () =>
    set({
      cameraZoom: DEFAULT_CAMERA_ZOOM,
      thirdPersonDistance: THIRD_PERSON_DEFAULT_DIST,
    }),

  syncTransformToNetwork: (x, y, z, rotationY) => {
    networkAdapter.updateLocalTransform(x, y, z, rotationY);
  },

  tickNetworkSimulation: (dt) => {
    networkAdapter.tickSimulation?.(dt);
  },
}));
