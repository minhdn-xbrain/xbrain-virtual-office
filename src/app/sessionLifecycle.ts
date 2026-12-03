import { clearOfficeOverlays } from '../ui/overlay/useOfficeOverlayStore';
import { setIdentitySession, useIdentityStore } from '../modules/identity';
import { receiveChatMessage, resetSocialSession, useSocialStore } from '../modules/social';
import { overlayManager, useOverlayUiStore } from '../ui/overlay/OverlayManager';
import { audioManager } from '../world/engine/audioManager';
import { inputManager } from '../world/engine/input/InputManager';
import { OFFICE_MAP_DATA } from '../world/map/officeMapData';
import { useWorldStore } from '../world/store/useWorldStore';
import { networkAdapter } from '../world/store/worldBindings';
import { authAdapter } from './authAdapter';
import { clearOfficeSession, hydrateOfficeSession } from './officeSession';
import { persistenceAdapter } from './persistenceAdapter';

function enterOffice(): boolean {
  const state = useIdentityStore.getState();
  const user = state.sessionUser;
  const nickname = (user?.displayName ?? state.nickname).trim().slice(0, 24);
  if (!nickname || !user) return false;
  audioManager.unlockFromUserGesture();
  void networkAdapter.connect({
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
  }, {
    onOnlineCountChange: (count) => useSocialStore.setState({ onlineCount: Math.max(1, count) }),
    onChairOccupancyChange: (occupiedChairs) => useWorldStore.setState({ occupiedChairs }),
    onRemotePlayersChange: (remotePlayers) => useSocialStore.setState({ remotePlayers }),
    onChatMessage: receiveChatMessage,
  });
  void hydrateOfficeSession(user);
  useIdentityStore.setState({ nickname, sessionUser: { ...user, displayName: nickname } });
  useSocialStore.setState({ activeChatChannel: 'proximity', chatOpen: false });
  clearOfficeOverlays();
  useWorldStore.getState().startWorldSession();
  return true;
}

const enterError = { ok: false, errorVi: 'Không thể vào văn phòng. Vui lòng thử lại.' } as const;

export async function loginGuest(displayName: string) {
  const world = await persistenceAdapter.loadOfficeWorldState(useIdentityStore.getState().sessionUser?.id);
  if (!world.guestAccessEnabled) {
    return { ok: false, errorVi: 'Quyền truy cập Khách hiện đang tạm tắt. Vui lòng đăng nhập bằng tài khoản Nhân viên.' } as const;
  }
  const { avatarPresetId, clothingColorId } = useIdentityStore.getState();
  const result = await authAdapter.createGuestSession(displayName, avatarPresetId, clothingColorId);
  if (!result.ok) return result;
  setIdentitySession(result.user);
  return enterOffice() ? { ok: true } as const : enterError;
}

export async function loginEmployee(username: string, password: string) {
  const { avatarPresetId, clothingColorId } = useIdentityStore.getState();
  const result = await authAdapter.authenticateEmployee(username, password, avatarPresetId, clothingColorId);
  if (!result.ok) return result;
  setIdentitySession(result.user);
  return enterOffice() ? { ok: true } as const : enterError;
}

export async function restoreSession(): Promise<boolean> {
  const user = await authAdapter.getCurrentSession();
  if (!user) return false;
  setIdentitySession(user);
  return enterOffice();
}

export async function logout(): Promise<void> {
  const world = useWorldStore.getState();
  if (world.sittingChairId) networkAdapter.releaseChair(world.sittingChairId);
  inputManager.clearHeldKeys();
  overlayManager.clearAll();
  useOverlayUiStore.getState().closeAllUiPopovers();
  networkAdapter.disconnect();
  clearOfficeSession();
  await authAdapter.logout();
  useIdentityStore.setState({ sessionUser: null, nickname: '' });
  resetSocialSession();
  clearOfficeOverlays();
  world.stopWorldSession();
}
