import { create } from 'zustand';
import type { RoomOfficePort } from '../../../kernel/ports/NetworkPort';
import type { SessionUser, WorkingStatus } from '../../../kernel/types/identity';
import { AVATAR_PRESETS, getAvatarPresetById } from '../../../world/config/avatars';

let network: Pick<RoomOfficePort, 'updateLocalProfile'>;

export function connectIdentityNetwork(adapter: Pick<RoomOfficePort, 'updateLocalProfile'>): void {
  network = adapter;
}

interface IdentityState {
  sessionUser: SessionUser | null;
  sessionError: string;
  nickname: string;
  avatarPresetId: string;
  clothingColorId: string;
  hasGlasses: boolean;
  hasHeadphones: boolean;
  workingStatus: WorkingStatus;
  setNickname: (name: string) => void;
  setAvatarPresetId: (id: string) => void;
  setClothingColorId: (id: string) => void;
  setHasGlasses: (enabled: boolean) => void;
  setHasHeadphones: (enabled: boolean) => void;
  setWorkingStatus: (status: WorkingStatus) => void;
}

export const useIdentityStore = create<IdentityState>((set) => ({
  sessionUser: null,
  sessionError: '',

  nickname: '',

  avatarPresetId: AVATAR_PRESETS[0].id,

  clothingColorId: AVATAR_PRESETS[0].defaultShirtId,

  hasGlasses: AVATAR_PRESETS[0].hasGlasses,

  hasHeadphones: false,

  workingStatus: 'available',

  setNickname: (name) => set({ nickname: name.slice(0, 24) }),

  setAvatarPresetId: (id) => {
    const preset = getAvatarPresetById(id);
    set({
      avatarPresetId: id,
      clothingColorId: preset.defaultShirtId,
      hasGlasses: preset.hasGlasses,
    });
    network.updateLocalProfile?.({
      avatarPresetId: id,
      clothingColorId: preset.defaultShirtId,
      hasGlasses: preset.hasGlasses,
    });
  },

  setClothingColorId: (id) => {
    set({ clothingColorId: id });
    network.updateLocalProfile?.({ clothingColorId: id });
  },

  setHasGlasses: (enabled) => {
    set({ hasGlasses: enabled });
    network.updateLocalProfile?.({ hasGlasses: enabled });
  },

  setHasHeadphones: (enabled) => {
    set({ hasHeadphones: enabled });
    network.updateLocalProfile?.({ hasHeadphones: enabled });
  },

  setWorkingStatus: (status) => {
    set({ workingStatus: status });
    network.updateLocalProfile?.({ workingStatus: status });
  },
}));

export function setIdentitySession(user: SessionUser): void {
  useIdentityStore.setState({
    sessionUser: user,
    nickname: user.displayName,
    ...(useIdentityStore.getState().avatarPresetId !== user.avatarPresetId && {
      hasGlasses: getAvatarPresetById(user.avatarPresetId).hasGlasses,
    }),
    avatarPresetId: user.avatarPresetId,
    clothingColorId: user.clothingColorId,
  });
}
