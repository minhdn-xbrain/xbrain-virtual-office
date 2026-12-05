import { create } from 'zustand';
import type { OfficeWorldState } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import type { AvatarCosmetics, AvatarLoadout, DeskPreset, DeskSlotId } from '../../../kernel/types/customization';
import { createCustomizationActions } from '../services/clientActions';

let officeClient: OfficeClientPort;

export function connectCustomizationClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface CustomizationState extends ReturnType<typeof createCustomizationActions> {
  claimedDeskId: string | null;
  deskLayouts: OfficeWorldState['deskLayouts'];
  avatarCosmetics: AvatarCosmetics;
  avatarLoadouts: readonly AvatarLoadout[];
  deskPresets: readonly DeskPreset[];
  deskShowcaseSettings?: import('../../../kernel/types/customization').DeskShowcaseSettings;
  deskShowcaseVotes?: import('../../../kernel/types/customization').DeskShowcaseVotes;
  officeMoments: NonNullable<OfficeWorldState['officeMoments']>;
  deskPlacementAssetIds: Partial<Record<DeskSlotId, string>>;
}

export const useCustomizationStore = create<CustomizationState>(() => ({
  claimedDeskId: null,
  deskLayouts: {},
  avatarCosmetics: {},
  avatarLoadouts: [],
  deskPresets: [],
  deskPlacementAssetIds: {},
  officeMoments: [],

  ...createCustomizationActions(() => officeClient),
}));
