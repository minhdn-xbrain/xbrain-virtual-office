import { create } from 'zustand';
import type { RoomOfficePort } from '../../../kernel/ports/NetworkPort';
import type { AvatarCustomization, SessionUser, WorkingStatus } from '../../../kernel/types/identity';
import { AVATAR_PRESETS, getAvatarPresetById } from '../../../world/config/avatars';

let network: Pick<RoomOfficePort, 'updateLocalProfile'>;
let nextAppearanceEpoch = 0;
type AppearanceSave = (change: Partial<AvatarCustomization>) => Promise<AvatarCustomization>;
type AppearanceLane = { epoch: number; pending: number; uncertain: boolean; tail: Promise<void> };
let appearanceLane: AppearanceLane | undefined;

export function connectIdentityNetwork(adapter: Pick<RoomOfficePort, 'updateLocalProfile'>): void {
  network = adapter;
}

interface IdentityState {
  sessionUser: SessionUser | null;
  sessionError: string;
  appearanceEpoch: number;
  appearanceSaveStatus: 'idle' | 'saving' | 'unconfirmed';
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
  appearanceEpoch: 0,
  appearanceSaveStatus: 'idle',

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
    appearanceEpoch: ++nextAppearanceEpoch,
    appearanceSaveStatus: 'idle',
    nickname: user.displayName,
    hasGlasses: user.hasGlasses ?? getAvatarPresetById(user.avatarPresetId).hasGlasses,
    hasHeadphones: user.hasHeadphones ?? false,
    avatarPresetId: user.avatarPresetId,
    clothingColorId: user.clothingColorId,
  });
}

/**
 * Session-scoped FIFO survives Profile remounts. The private epoch is not a credential or a storage key.
 * Only the existing adapter can authorize persistence. A finished save must never overwrite a later login.
 */
export function saveConfirmedSessionAppearance(
  change: Partial<AvatarCustomization>,
  save: AppearanceSave,
): Promise<void> {
  const { sessionUser, appearanceEpoch } = useIdentityStore.getState();
  if (!sessionUser) return Promise.resolve();
  const current = () => {
    const state = useIdentityStore.getState();
    return state.appearanceEpoch === appearanceEpoch &&
      state.sessionUser?.id === sessionUser.id &&
      state.sessionUser.accountType === sessionUser.accountType
      ? state.sessionUser
      : null;
  };
  if (appearanceLane?.epoch !== appearanceEpoch) {
    appearanceLane = { epoch: appearanceEpoch, pending: 0, uncertain: false, tail: Promise.resolve() };
  }
  const lane = appearanceLane;
  if (!lane.pending) lane.uncertain = false;
  lane.pending++;
  useIdentityStore.setState({ appearanceSaveStatus: 'saving' });
  const run = lane.tail.then(async () => {
    try {
      if (!current()) return;
      let appearance: AvatarCustomization;
      try {
        appearance = await save(change);
      } catch {
        lane.uncertain = true;
        return;
      }
      const owner = current();
      if (!owner) return;
      useIdentityStore.setState({ ...appearance, sessionUser: { ...owner, ...appearance } });
      try {
        network?.updateLocalProfile?.(appearance);
      } catch {
        // The session save was already confirmed; the next join reads its committed appearance.
      }
    } finally {
      lane.pending--;
      if (current()) {
        useIdentityStore.setState({
          appearanceSaveStatus: lane.pending ? 'saving' : lane.uncertain ? 'unconfirmed' : 'idle',
        });
      }
    }
  });
  lane.tail = run;
  return run;
}
