import { create } from 'zustand';
import type { ActiveModalType } from '../../kernel/types/world';

interface OfficeOverlayState {
  activeModal: ActiveModalType;
  visitedDeskId: string | null;
  openDeskShowcase: (deskId?: string) => void;
  profilePopoverOpen: boolean;
  zoneDropdownOpen: boolean;
  selectedCharacterId: string | null;
  setActiveModal: (modal: ActiveModalType) => void;
  closeActiveModal: () => void;
  setProfilePopoverOpen: (open: boolean) => void;
  setZoneDropdownOpen: (open: boolean) => void;
  selectCharacter: (id: string | null) => void;
}

interface OfficeOverlayBindings {
  canOpenModal: (modal: NonNullable<ActiveModalType>) => boolean;
  onModalOpened: () => void;
}

let bindings: OfficeOverlayBindings;

export function configureOfficeOverlay(bind: OfficeOverlayBindings): void {
  bindings = bind;
}

const initialState = {
  activeModal: null,
  visitedDeskId: null,
  profilePopoverOpen: false,
  zoneDropdownOpen: false,
  selectedCharacterId: null,
};

export const useOfficeOverlayStore = create<OfficeOverlayState>((set, get) => ({
  ...initialState,
  setActiveModal: (modal) => {
    if (modal === null) {
      set({ activeModal: null });
      return;
    }
    if (!bindings.canOpenModal(modal)) return;
    bindings.onModalOpened();
    set({ ...initialState, activeModal: modal });
  },
  openDeskShowcase: (deskId) => {
    get().setActiveModal('deskShowcase');
    set({ visitedDeskId: deskId ?? null, selectedCharacterId: null });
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
}));

export function clearOfficeOverlays(): void {
  useOfficeOverlayStore.setState(initialState);
}
