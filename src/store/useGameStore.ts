import { create } from 'zustand';
import { AVATAR_PRESETS } from '../config/avatars';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import {
  getNextCameraMode,
  THIRD_PERSON_DEFAULT_DIST,
  THIRD_PERSON_MAX_DIST,
  THIRD_PERSON_MIN_DIST,
} from '../engine/cameraMath';
import { computeSafeStandPosition, sanitizeChatMessage } from '../engine/interaction';
import { findZoneAtPosition } from '../engine/movement';
import { playerRuntime, resetPlayerRuntime } from '../engine/playerRuntime';
import { MockNetworkAdapter } from '../network/MockNetworkAdapter';
import type { NetworkAdapter } from '../network/NetworkAdapter';
import type {
  ActiveEmote,
  ActiveSpeechBubble,
  CameraMode,
  ChatMessage,
  EmoteType,
  GameScreen,
  PlayerActivityStatus,
  ZoneData,
} from '../types/game';

export const MIN_CAMERA_ZOOM = 30;
export const MAX_CAMERA_ZOOM = 84;
export const DEFAULT_CAMERA_ZOOM = 48;
export const SPEECH_BUBBLE_DURATION_MS = 6000;
export const EMOTE_DURATION_MS = 2600;

const networkAdapter: NetworkAdapter = new MockNetworkAdapter();

let bubbleTimeoutId: number | null = null;
let emoteTimeoutId: number | null = null;

interface GameStoreState {
  screen: GameScreen;
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  onlineCount: number;
  activityStatus: PlayerActivityStatus;
  currentZone: ZoneData | null;

  // Chair system
  sittingChairId: string | null;
  nearbyChairId: string | null;
  occupiedChairs: Record<string, string>;

  // Chat system (local demo)
  chatOpen: boolean;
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
  enterOffice: (overrideNickname?: string) => boolean;
  returnToWelcome: () => void;
  setActivityStatus: (status: PlayerActivityStatus) => void;
  setCurrentZone: (zone: ZoneData | null) => void;
  setNearbyChairId: (chairId: string | null) => void;
  toggleSitChair: () => void;
  setChatOpen: (open: boolean) => void;
  sendChat: (rawText: string) => boolean;
  triggerEmote: (emote: EmoteType) => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleCameraMode: () => void;
  adjustCameraZoom: (delta: number) => void;
  adjustThirdPersonDistance: (delta: number) => void;
  resetCameraZoom: () => void;
  syncTransformToNetwork: (x: number, y: number, z: number, rotationY: number) => void;
}

const initialSpawnZone = findZoneAtPosition(
  OFFICE_MAP_DATA.spawnPoint.x,
  OFFICE_MAP_DATA.spawnPoint.z,
  OFFICE_MAP_DATA.zones,
);

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'title',
  nickname: '',
  avatarPresetId: AVATAR_PRESETS[0].id,
  clothingColorId: AVATAR_PRESETS[0].defaultShirtId,
  onlineCount: 1,
  activityStatus: 'idle',
  currentZone: initialSpawnZone,

  sittingChairId: null,
  nearbyChairId: null,
  occupiedChairs: {},

  chatOpen: false,
  chatMessages: [
    {
      id: 'welcome-sys-1',
      senderId: 'system',
      senderName: 'Hệ thống',
      text: 'Chào mừng đến Virtual Office! (Chế độ Demo nội bộ — tin nhắn chỉ hiển thị cục bộ)',
      timestamp: Date.now(),
      isSystem: true,
    },
  ],
  speechBubble: null,

  activeEmote: null,

  cameraMode: 'isometric',
  cameraZoom: DEFAULT_CAMERA_ZOOM,
  thirdPersonDistance: THIRD_PERSON_DEFAULT_DIST,

  setNickname: (name) => set({ nickname: name.slice(0, 24) }),

  setAvatarPresetId: (id) => {
    const preset = AVATAR_PRESETS.find((p) => p.id === id);
    set({
      avatarPresetId: id,
      ...(preset ? { clothingColorId: preset.defaultShirtId } : {}),
    });
  },

  setClothingColorId: (id) => set({ clothingColorId: id }),

  enterOffice: (overrideNickname) => {
    const state = get();
    const trimmed = (overrideNickname ?? state.nickname).trim().slice(0, 24);
    if (!trimmed) {
      return false;
    }

    resetPlayerRuntime();

    void networkAdapter.connect(
      {
        nickname: trimmed,
        avatarPresetId: state.avatarPresetId,
        clothingColorId: state.clothingColorId,
        spawnX: OFFICE_MAP_DATA.spawnPoint.x,
        spawnZ: OFFICE_MAP_DATA.spawnPoint.z,
        spawnYaw: OFFICE_MAP_DATA.spawnPoint.rotationY,
      },
      {
        onOnlineCountChange: (count) => set({ onlineCount: Math.max(1, count) }),
        onChairOccupancyChange: (occupied) => set({ occupiedChairs: occupied }),
        onChatMessage: (msg) => {
          set((prev) => ({
            chatMessages: [...prev.chatMessages.slice(-40), msg],
          }));
        },
      },
    );

    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'playing';
      document.body.dataset.cameraMode = 'isometric';
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }

    set({
      nickname: trimmed,
      screen: 'playing',
      activityStatus: 'idle',
      sittingChairId: null,
      nearbyChairId: null,
      currentZone: initialSpawnZone,
      chatOpen: false,
      cameraMode: 'isometric',
    });
    return true;
  },

  returnToWelcome: () => {
    networkAdapter.disconnect();
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'title';
      document.body.dataset.cameraMode = 'isometric';
    }
    set({
      screen: 'title',
      sittingChairId: null,
      nearbyChairId: null,
      chatOpen: false,
      speechBubble: null,
      activeEmote: null,
      cameraMode: 'isometric',
    });
  },

  setActivityStatus: (status) => {
    if (get().activityStatus !== status) {
      set({ activityStatus: status });
    }
  },

  setCurrentZone: (zone) => {
    if (get().currentZone?.id !== zone?.id) {
      set({ currentZone: zone });
    }
  },

  setNearbyChairId: (chairId) => {
    if (get().nearbyChairId !== chairId) {
      set({ nearbyChairId: chairId });
    }
  },

  toggleSitChair: () => {
    const state = get();
    if (state.screen !== 'playing') return;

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
      playerRuntime.seatY = 0;
      playerRuntime.y = 0;

      set({
        sittingChairId: null,
        activityStatus: 'idle',
      });
      return;
    }

    // Sit on nearby chair
    if (!state.nearbyChairId) return;
    const targetChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === state.nearbyChairId);
    if (!targetChair) return;

    const granted = networkAdapter.requestSitChair(targetChair.id);
    if (!granted) return;

    playerRuntime.x = targetChair.x;
    playerRuntime.z = targetChair.z;
    playerRuntime.rotationY = targetChair.facingYaw;
    playerRuntime.sitting = true;
    playerRuntime.seatY = targetChair.seatY;
    playerRuntime.isMoving = false;
    playerRuntime.speed = 0;

    set({
      sittingChairId: targetChair.id,
      activityStatus: 'sitting',
    });
  },

  setChatOpen: (open) => {
    set({ chatOpen: open });
  },

  sendChat: (rawText) => {
    const clean = sanitizeChatMessage(rawText, 140);
    if (!clean) return false;

    const msg = networkAdapter.sendChatMessage(clean);
    if (!msg) return false;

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
    return true;
  },

  triggerEmote: (emote) => {
    if (get().screen !== 'playing') return;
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
    if (state.screen !== 'playing') return;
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
}));
