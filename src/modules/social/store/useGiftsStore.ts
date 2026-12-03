import { create } from 'zustand';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import { createGiftsActions } from '../services/clientActions';
import type { GiftBurstNotice } from '../services/giftPresentation';

let giftBurstTimeoutId: number | null = null;

let officeClient: OfficeClientPort;

export function connectGiftsClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface GiftsState extends ReturnType<typeof createGiftsActions> {
  recentGiftBurst: GiftBurstNotice | null;
}

export const useGiftsStore = create<GiftsState>((set) => ({
  recentGiftBurst: null,
  ...createGiftsActions(() => officeClient, (burst) => {
    set({ recentGiftBurst: burst });
    if (typeof window !== 'undefined') {
      if (giftBurstTimeoutId !== null) window.clearTimeout(giftBurstTimeoutId);
      giftBurstTimeoutId = window.setTimeout(() => {
        set((state) => state.recentGiftBurst?.id === burst.id ? { recentGiftBurst: null } : state);
        giftBurstTimeoutId = null;
      }, 4500);
    }
  }),
}));
