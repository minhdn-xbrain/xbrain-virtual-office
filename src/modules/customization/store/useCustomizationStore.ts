import { create } from 'zustand';
import type { OfficeWorldState } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import { createCustomizationActions } from '../services/clientActions';

let officeClient: OfficeClientPort;

export function connectCustomizationClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface CustomizationState extends ReturnType<typeof createCustomizationActions> {
  claimedDeskId: string | null;
  deskLayouts: OfficeWorldState['deskLayouts'];
}

export const useCustomizationStore = create<CustomizationState>(() => ({
  claimedDeskId: null,
  deskLayouts: {},

  ...createCustomizationActions(() => officeClient),
}));
