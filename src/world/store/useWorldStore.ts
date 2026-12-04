import { useOfficeOverlayStore } from '../../ui/overlay/useOfficeOverlayStore';
import { networkAdapter, worldBindings } from './worldBindings';
import { useWorldProjection } from './useWorldProjection';
import { create } from 'zustand';
import { ARCADE_STATIONS } from '../config/arcadeStations';
import { OFFICE_MAP_DATA } from '../map/officeMapData';
import { audioManager } from '../engine/audioManager';
import {
  getNextCameraMode,
  THIRD_PERSON_DEFAULT_DIST,
  THIRD_PERSON_MAX_DIST,
  THIRD_PERSON_MIN_DIST,
} from '../engine/cameraMath';
import { computeSafeStandPosition, isWorkstationChair, resolveContextualInteraction } from '../engine/interaction';
import { DEFAULT_LIGHTING_MODE, isDeskLampIlluminated } from '../engine/lighting';
import { findZoneAtPosition } from '../engine/movement';
import {
  clearAutoApproachRuntime,
  playerRuntime,
  resetPlayerRuntime,
} from '../engine/playerRuntime';
import { movementCoordinator } from '../engine/movement/MovementCoordinator';
import type { ActiveEmote, ActiveSpeechBubble, ChatChannel, ChatMessage, EmoteType } from '../../kernel/types/social';
import type { ActiveModalType, HeldItemType, NetworkPlayerSnapshot } from '../../kernel/types/world';
import type { ZoneId } from '../../kernel/types/zone';
import type { CameraMode, ContextualInteractionTarget, GameScreen, LightingMode, PlayerActivityStatus, SnapSlotState, ZoneData } from '../types/worldTypes';

export const MIN_CAMERA_ZOOM = 20;
export const MAX_CAMERA_ZOOM = 76;
export const DEFAULT_CAMERA_ZOOM = 38;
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

interface WorldStoreState {
  startWorldSession: () => void;
  stopWorldSession: () => void;
  screen: GameScreen;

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

  // HUD Overlays & Social


  // Chat system

  cameraMode: CameraMode;
  cameraZoom: number;
  thirdPersonDistance: number;

  // Actions

  setActivityStatus: (status: PlayerActivityStatus) => void;
  setCurrentZone: (zone: ZoneData | null) => void;
  setNearbyChairId: (chairId: string | null) => void;
  setActiveInteraction: (target: ContextualInteractionTarget | null) => void;
  executeContextualInteraction: () => void;
  toggleSitChair: () => void;
  sitOnChairById: (chairId: string) => boolean;
  applyNetworkChair: (chairId: string | null) => void;
  toggleDeskLamp: (lampId: string, key?: string) => boolean | Promise<boolean>;
  setLightingMode: (mode: LightingMode) => void;
  toggleAudio: () => void;

  approachCharacter: (id: string) => boolean;
  cancelAutoApproach: () => void;
  teleportToZone: (zoneId: ZoneId) => boolean;

  setCameraMode: (mode: CameraMode) => void;
  cycleCameraMode: () => void;
  adjustCameraZoom: (delta: number) => void;
  adjustThirdPersonDistance: (delta: number) => void;
  resetCameraZoom: () => void;
}

const initialSpawnZone = findZoneAtPosition(
  OFFICE_MAP_DATA.spawnPoint.x,
  OFFICE_MAP_DATA.spawnPoint.z,
  OFFICE_MAP_DATA.zones,
);

export const useWorldStore = create<WorldStoreState>((set, get) => ({
  screen: 'title',

  startWorldSession: () => {
    resetPlayerRuntime();
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'playing';
      document.body.dataset.cameraMode = 'isometric';
      document.body.dataset.lightingMode = get().lightingMode;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    set({
      screen: 'playing',
      activityStatus: 'idle',
      sittingChairId: null,
      nearbyChairId: null,
      heldItem: null,
      snapSlotStates: createInitialSnapSlotStates(),
      deskLampStates: createInitialDeskLampStates(),
      activeInteraction: null,
      currentZone: initialSpawnZone,
      cameraMode: 'isometric',
    });
  },

  stopWorldSession: () => {
    clearAutoApproachRuntime();
    movementCoordinator.cancel('explicit');
    worldBindings.cancelInteraction();
    resetPlayerRuntime();
    if (typeof document !== 'undefined') {
      document.body.dataset.state = 'title';
      document.body.dataset.cameraMode = 'isometric';
    }
    set({
      screen: 'title',
      sittingChairId: null,
      nearbyChairId: null,
      heldItem: null,
      activeInteraction: null,
      cameraMode: 'isometric',
      occupiedChairs: {},
      activityStatus: 'idle',
      currentZone: initialSpawnZone,
      snapSlotStates: createInitialSnapSlotStates(),
      deskLampStates: createInitialDeskLampStates(),
    });
  },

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



  cameraMode: 'isometric',
  cameraZoom: DEFAULT_CAMERA_ZOOM,
  thirdPersonDistance: THIRD_PERSON_DEFAULT_DIST,

  setActivityStatus: (status) => {
    if (get().activityStatus !== status) {
      set({ activityStatus: status });
    }
  },

  setCurrentZone: (zone) => {
    const prev = get().currentZone;
    if (prev?.id !== zone?.id) {
      set({ currentZone: zone });
      worldBindings.changeZone(zone?.id ?? null);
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
    if (state.screen !== 'playing' || useOfficeOverlayStore.getState().activeModal !== null || useWorldProjection.getState().chatOpen) return;
    worldBindings.triggerContextualInteraction();
  },

  sitOnChairById: (chairId) => {
    const state = get();
    if (state.screen !== 'playing') return false;
    const targetChair = OFFICE_MAP_DATA.chairs.find((c) => c.id === chairId);
    if (!targetChair) return false;

    if (networkAdapter.mode === 'local-mock' && state.sittingChairId && state.sittingChairId !== chairId) {
      networkAdapter.releaseChair(state.sittingChairId);
    }

    if (!networkAdapter.requestSitChair(targetChair.id)) return false;
    if (networkAdapter.mode === 'local-mock') get().applyNetworkChair(chairId);
    return true;
  },

  applyNetworkChair: (chairId) => {
    const state = get();
    if (state.screen !== 'playing') return;
    if (chairId === state.sittingChairId) return;
    if (chairId === null) {
      Object.assign(playerRuntime, { sitting: false, isTyping: false, seatY: 0, y: 0, vx: 0, vz: 0, isMoving: false, speed: 0 });
      audioManager.playChairStand();
      set({ sittingChairId: null, activityStatus: 'idle' });
      return;
    }
    const targetChair = OFFICE_MAP_DATA.chairs.find((chair) => chair.id === chairId);
    if (!targetChair) return;

    clearAutoApproachRuntime();
    movementCoordinator.cancel('sit');
    playerRuntime.x = targetChair.x;
    playerRuntime.z = targetChair.z;
    playerRuntime.y = 0;
    playerRuntime.vx = playerRuntime.vz = 0;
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
    if (networkAdapter.mode === 'local-mock' && targetChair.workstationDeskId) worldBindings.recordActivityEvent('morning_start');
  },

  toggleSitChair: () => {
    const state = get();
    if (state.screen !== 'playing') return;

    audioManager.unlockFromUserGesture();

    // Stand up if currently sitting
    if (state.sittingChairId) {
      const chair = OFFICE_MAP_DATA.chairs.find((c) => c.id === state.sittingChairId);
      networkAdapter.releaseChair(state.sittingChairId);
      if (networkAdapter.mode === 'multiplayer') return;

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

  toggleDeskLamp: (lampId, key) => {
    const state = get();
    const lampDef = OFFICE_MAP_DATA.deskLamps.find((l) => l.id === lampId);
    if (!lampDef) return false;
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
    if (networkAdapter.mode === 'multiplayer') {
      const actor = worldBindings.identity.getSession(networkAdapter.localPlayerId);
      return networkAdapter.submitWorldAction?.({ type: 'interact', entityId: lampId, active: nextOn }, key).then((result) => {
        if (!result.ok || actor !== worldBindings.identity.getSession(networkAdapter.localPlayerId)) return false;
        audioManager.playLampToggle(nextOn);
        return true;
      }) ?? false;
    }
    audioManager.playLampToggle(nextOn);
    set({
      deskLampStates: {
        ...state.deskLampStates,
        [lampId]: { isOn: nextOn, manuallyToggled: true },
      },
    });
    return true;
  },

  setLightingMode: (mode) => {
    if (get().lightingMode === mode) return;
    set({ lightingMode: mode });
    if (typeof document !== 'undefined') {
      document.body.dataset.lightingMode = mode;
    }
  },

  toggleAudio: () => {
    audioManager.unlockFromUserGesture();
    const next = audioManager.toggleEnabled();
    set({ audioEnabled: next });
  },

  approachCharacter: (id) => {
    const state = get();
    if (state.screen !== 'playing' || useOfficeOverlayStore.getState().activeModal !== null || useWorldProjection.getState().chatOpen) {
      return false;
    }
    const target = networkAdapter.getRemotePose?.(id) ?? useWorldProjection.getState().remotePlayers.find((p) => p.id === id);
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
    worldBindings.cancelInteraction();
  },

  teleportToZone: (zoneId) => {
    const state = get();
    if (state.screen !== 'playing' || !worldBindings.identity.hasPermission(networkAdapter.localPlayerId, 'world.move')) return false;
    const anchor = OFFICE_MAP_DATA.zoneAnchors.find((a) => a.zoneId === zoneId);
    const zone = OFFICE_MAP_DATA.zones.find((z) => z.id === zoneId) ?? null;
    if (!anchor || !zone) return false;
    if (networkAdapter.mode === 'multiplayer') {
      if (!networkAdapter.requestTravel?.({ zoneId })) return false;
      useOfficeOverlayStore.getState().setZoneDropdownOpen(false);
      return true;
    }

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
    worldBindings.cancelInteraction();
    playerRuntime.vx = 0;
    playerRuntime.vz = 0;
    playerRuntime.isMoving = false;
    playerRuntime.speed = 0;

    // 3. Move player cleanly to safe anchor while preserving heldItem
    playerRuntime.positionRevision += 1;
    playerRuntime.x = anchor.x;
    playerRuntime.z = anchor.z;
    playerRuntime.rotationY = anchor.rotationY;

    networkAdapter.updateLocalTransform(anchor.x, 0, anchor.z, anchor.rotationY);
    worldBindings.changeZone(zoneId, true);
    useOfficeOverlayStore.getState().setZoneDropdownOpen(false);

    const nextOccupied = { ...state.occupiedChairs };
    if (state.sittingChairId) {
      delete nextOccupied[state.sittingChairId];
    }

    const immediateInteraction = resolveContextualInteraction({
      playerX: anchor.x,
      playerZ: anchor.z,
      sittingChairId: null,
      heldItem: state.heldItem,
      activeModal: useOfficeOverlayStore.getState().activeModal,
      chatOpen: useWorldProjection.getState().chatOpen,
      inputFocused: false,
      chairs: OFFICE_MAP_DATA.chairs,
      occupiedChairIds: new Set(Object.keys(nextOccupied)),
      snapSlots: OFFICE_MAP_DATA.snapSlots,
      snapSlotStates: state.snapSlotStates,
      deskLamps: OFFICE_MAP_DATA.deskLamps,
      deskLampStates: state.deskLampStates,
      interactables: OFFICE_MAP_DATA.interactables,
      arcadeStations: ARCADE_STATIONS,
      hiddenObjects: worldBindings.getRemainingDailyHiddenObjects(),
      lightingMode: state.lightingMode,
    });

    set({
      sittingChairId: null,
      nearbyChairId: null,
      occupiedChairs: nextOccupied,
      activeInteraction: immediateInteraction,
      activityStatus: 'idle',
      currentZone: zone,
    });
    return true;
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
    if (state.screen !== 'playing' || useOfficeOverlayStore.getState().activeModal !== null) return;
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
}));
