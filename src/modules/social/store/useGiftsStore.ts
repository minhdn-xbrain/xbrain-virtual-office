import { create } from 'zustand';
import type { AssetGift } from '../../../kernel/types/assetGift';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import { createGiftsActions } from '../services/clientActions';
import type { GiftBurstNotice } from '../services/giftPresentation';

let giftBurstTimeoutId: number | null = null;

let officeClient: OfficeClientPort;

export function connectGiftsClient(client: OfficeClientPort): void {
  officeClient = client;
}

import type { GiftCampaignScheduleSummary } from '../../../kernel/types/giftCampaignSchedule';

interface GiftsState extends ReturnType<typeof createGiftsActions> {
  recentGiftBurst: GiftBurstNotice | null;
  draftGiftRecipient: { id: string; displayName: string } | null;
  setDraftGiftRecipient: (recipient: { id: string; displayName: string } | null) => void;
  assetGifts: readonly AssetGift[];
  campaignSchedules: readonly GiftCampaignScheduleSummary[];
  campaignAutomaticDelivery: boolean;
  acceptsAssetGifts: boolean;
}

export const useGiftsStore = create<GiftsState>((set) => ({
  recentGiftBurst: null,
  draftGiftRecipient: null,
  setDraftGiftRecipient: (recipient) => set({ draftGiftRecipient: recipient }),
  assetGifts: [],
  campaignSchedules: [],
  campaignAutomaticDelivery: true,
  acceptsAssetGifts: true,
  ...createGiftsActions(
    () => officeClient,
    (burst) => {
      set({ recentGiftBurst: burst });
      if (typeof window !== 'undefined') {
        if (giftBurstTimeoutId !== null) window.clearTimeout(giftBurstTimeoutId);
        giftBurstTimeoutId = window.setTimeout(() => {
          set((state) => (state.recentGiftBurst?.id === burst.id ? { recentGiftBurst: null } : state));
          giftBurstTimeoutId = null;
        }, 4500);
      }
    },
  ),
}));
