import { LogicalOperations } from './logicalOperations';
import {
  interactionCoordinator,
  startFloorWalk,
  useSelectedWorldItem,
} from '../world/engine/interaction/officeInteractionRuntime';
import { clearOfficeOverlays } from '../ui/overlay/useOfficeOverlayStore';
import { setIdentitySession, useIdentityStore } from '../modules/identity';
import { receiveChatMessage, resetSocialSession, useSocialStore } from '../modules/social';
import { overlayManager, useOverlayUiStore } from '../ui/overlay/OverlayManager';
import { audioManager } from '../world/engine/audioManager';
import { inputManager } from '../world/engine/input/InputManager';
import type { HeldItemType } from '../kernel/types/world';
import type { RoomTransform, WorldProjectionSnapshot } from '../../shared/multiplayer/types/world';
import { playerRuntime, clearAutoApproachRuntime } from '../world/engine/playerRuntime';
import { movementCoordinator } from '../world/engine/movement/MovementCoordinator';
import { useWorldProjection } from '../world/store/useWorldProjection';
import { findZoneAtPosition } from '../world/engine/movement';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import { useWorldStore } from '../world/store/useWorldStore';
import { networkAdapter } from '../world/store/worldBindings';
import { authAdapter } from './authAdapter';
import {
  applyLiveCommunityGoal,
  applyLiveDeskLayout,
  applyLiveOfficeMoments,
  clearOfficeSession,
  hydrateOfficeSession,
  refreshOfficeSession,
} from './officeSession';
import { useNotificationStore } from '../ui/hud/useNotificationStore';
import { persistenceAdapter } from './persistenceAdapter';

function applyPosition(transform: RoomTransform): void {
  const { x, y, z, rotationY } = transform;
  Object.assign(playerRuntime, { x, y, z, rotationY, vx: 0, vz: 0, isMoving: false, speed: 0 });
  clearAutoApproachRuntime();
  movementCoordinator.cancel('teleport');
  const zone = findZoneAtPosition(x, z, OFFICE_MAP_DATA.zones);
  if (zone) useWorldStore.getState().setCurrentZone(zone);
}

function applyWorld(snapshot: WorldProjectionSnapshot): void {
  useWorldProjection.setState({ replicatedWorld: snapshot });
  useWorldStore.setState((current) => ({
    snapSlotStates: Object.keys(snapshot.slots).length ? snapshot.slots : current.snapSlotStates,
  }));
}

async function enterOffice(): Promise<boolean> {
  const state = useIdentityStore.getState();
  const user = state.sessionUser;
  const nickname = (user?.displayName ?? state.nickname).trim().slice(0, 24);
  if (!nickname || !user) return false;
  audioManager.unlockFromUserGesture();
  const giftNotifications = new LogicalOperations();
  const refreshOffice = () => {
    if (useIdentityStore.getState().sessionUser?.id !== user.id) return;
    void refreshOfficeSession().catch(() => {
      if (useIdentityStore.getState().sessionUser?.id !== user.id) return;
      useNotificationStore.getState().pushToast('Không thể cập nhật dữ liệu văn phòng.', 'warning');
    });
  };
  const connect = () =>
    networkAdapter.connect(
      {
        playerId: user.id,
        nickname,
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
        onOnlineCountChange: (count) => useSocialStore.setState({ onlineCount: count }),
        onNpcEnabledChange: (npcEnabled) => useWorldProjection.setState({ npcEnabled }),
        onChairOccupancyChange: (occupiedChairs) => useWorldStore.setState({ occupiedChairs }),
        onRemotePlayersChange: (remotePlayers) => useSocialStore.setState({ remotePlayers }),
        onChatMessage: receiveChatMessage,
        onWorldChange: applyWorld,
        onInventoryChange: refreshOffice,
        onDeskLayoutUpdated: applyLiveDeskLayout,
        onOfficeMomentsUpdated: applyLiveOfficeMoments,
        ...(networkAdapter.mode === 'multiplayer'
          ? {
              onRoomReconnected: refreshOffice,
              onMovementReadyChange: (roomMovementReady: boolean) => useWorldProjection.setState({ roomMovementReady }),
              onZoneTravelChange: (pendingTravelZone) => useWorldProjection.setState({ pendingTravelZone }),
              onOfficeAnnouncementUpdated: refreshOffice,
              onLocalHeldItemChange: (heldItem: HeldItemType) => useWorldStore.setState({ heldItem }),
              onPositionReset: (transform: RoomTransform) => {
                useWorldStore.getState().applyNetworkChair(null);
                if (Math.hypot(playerRuntime.x - transform.x, playerRuntime.z - transform.z) > 0.24) {
                  playerRuntime.positionRevision += 1;
                }
                applyPosition(transform);
              },
              onPositionCorrection: (offset: { x: number; z: number }) => {
                playerRuntime.x += offset.x;
                playerRuntime.z += offset.z;
              },
              onLocalChairChange: (chairId, transform) => {
                // A floor click can request standing and begin a route before the room confirms the stand pose.
                const standRoute =
                  chairId === null && transform && playerRuntime.sitting ? movementCoordinator.getState() : null;
                if (
                  transform &&
                  (chairId ||
                    playerRuntime.sitting ||
                    (!playerRuntime.autoApproachActive &&
                      Math.hypot(transform.x - playerRuntime.x, transform.z - playerRuntime.z) > 0.05))
                ) {
                  applyPosition(transform);
                }
                useWorldStore.getState().applyNetworkChair(chairId);
                if (standRoute?.mode === 'walk-to-point' && standRoute.active && standRoute.destination) {
                  startFloorWalk(standRoute.destination.x, standRoute.destination.z);
                }
              },
              onCommunityGoalUpdated: applyLiveCommunityGoal,
              onGiftReceived: (gift) =>
                giftNotifications.terminal(gift.id, () => {
                  if (useIdentityStore.getState().sessionUser?.id === user.id) {
                    useNotificationStore
                      .getState()
                      .pushToast(`${gift.fromPlayerName} đã tặng bạn ${gift.itemNameVi}.`, 'success');
                  }
                }),
              onNetworkError: (code, message) => {
                if (code === 'ROOM_SESSION_ENDED') {
                  if (
                    useIdentityStore.getState().sessionUser?.id === user.id &&
                    useWorldStore.getState().screen === 'playing'
                  ) {
                    leaveOffice('Phiên kết nối văn phòng đã kết thúc. Vui lòng đăng nhập lại.');
                  }
                  return;
                }
                useNotificationStore.getState().pushToast(message, 'warning');
              },
            }
          : {}),
      },
    );
  try {
    if (networkAdapter.mode === 'multiplayer') {
      await hydrateOfficeSession(user);
      await connect();
      // Catch changes committed between the initial snapshot and room membership.
      refreshOffice();
    } else {
      await Promise.all([connect(), hydrateOfficeSession(user)]);
    }
  } catch {
    networkAdapter.disconnect();
    interactionCoordinator.reset();
    useSelectedWorldItem.setState({ id: null });
    clearOfficeSession();
    useIdentityStore.setState({ sessionUser: null, nickname: '' });
    return false;
  }
  useIdentityStore.setState({ nickname, sessionError: '', sessionUser: { ...user, displayName: nickname } });
  useSocialStore.setState({ activeChatChannel: 'proximity', chatOpen: false });
  clearOfficeOverlays();
  useWorldStore.getState().startWorldSession();
  if (networkAdapter.mode === 'multiplayer') {
    const pose = networkAdapter.getLocalPose?.();
    if (pose) {
      applyPosition(pose);
      useWorldStore.getState().applyNetworkChair(pose.sittingChairId);
      useWorldStore.setState({ heldItem: pose.heldItem ?? null });
    }
    applyWorld(useWorldProjection.getState().replicatedWorld);
  }
  return true;
}

const enterError = { ok: false, errorVi: 'Không thể vào văn phòng. Vui lòng thử lại.' } as const;

export async function loginGuest(displayName: string) {
  if (persistenceAdapter.mode !== 'cloudflare-d1') {
    const world = await persistenceAdapter.loadOfficeWorldState(useIdentityStore.getState().sessionUser?.id);
    if (!world.guestAccessEnabled) {
      return {
        ok: false,
        errorVi: 'Quyền truy cập Khách hiện đang tạm tắt. Vui lòng đăng nhập bằng tài khoản Nhân viên.',
      } as const;
    }
  }
  const { avatarPresetId, clothingColorId } = useIdentityStore.getState();
  const result = await authAdapter.createGuestSession(displayName, avatarPresetId, clothingColorId);
  if (!result.ok) return result;
  setIdentitySession(result.user);
  return (await enterOffice()) ? ({ ok: true } as const) : enterError;
}

export async function loginEmployee(username: string, password: string, useAccountAvatar = false, rememberMe = true) {
  const { avatarPresetId, clothingColorId } = useIdentityStore.getState();
  const result = await authAdapter.authenticateEmployee(
    username,
    password,
    useAccountAvatar ? undefined : avatarPresetId,
    useAccountAvatar ? undefined : clothingColorId,
    rememberMe,
  );
  if (!result.ok) return result;
  setIdentitySession(result.user);
  return (await enterOffice()) ? ({ ok: true } as const) : enterError;
}

export async function restoreSession(): Promise<boolean> {
  const user = await authAdapter.getCurrentSession();
  if (!user) return false;
  setIdentitySession(user);
  if (!(await enterOffice())) throw new Error(enterError.errorVi);
  return true;
}

export async function logout(): Promise<void> {
  const world = useWorldStore.getState();
  try {
    await authAdapter.logout();
  } catch {
    useNotificationStore.getState().pushToast('Không thể đăng xuất ngay lúc này. Vui lòng thử lại.', 'warning');
    return;
  }
  if (world.sittingChairId) networkAdapter.releaseChair(world.sittingChairId);
  leaveOffice();
}

// Client-side exit only. A room close can replace this tab while another tab still uses the shared login.
function leaveOffice(sessionError = ''): void {
  inputManager.clearHeldKeys();
  overlayManager.clearAll();
  useOverlayUiStore.getState().closeAllUiPopovers();
  networkAdapter.disconnect();
  interactionCoordinator.reset();
  useSelectedWorldItem.setState({ id: null });
  clearOfficeSession();
  useIdentityStore.setState({ sessionUser: null, sessionError, nickname: '' });
  resetSocialSession();
  clearOfficeOverlays();
  useWorldStore.getState().stopWorldSession();
}
