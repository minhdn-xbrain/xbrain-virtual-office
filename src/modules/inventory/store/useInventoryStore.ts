import { create } from 'zustand';
import type { EquippedPetLoadout } from '../../../kernel/types/inventory';
import type { PlayerProfileState } from '../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../kernel/contracts/OfficeClientPort';
import { createInventoryActions } from '../services/clientActions';

let officeClient: OfficeClientPort;

export function connectInventoryClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface InventoryState extends ReturnType<typeof createInventoryActions> {
  inventory: PlayerProfileState['inventory'];
  equippedPet: EquippedPetLoadout | null;
}

export const useInventoryStore = create<InventoryState>(() => ({
  inventory: [],
  equippedPet: null,

  ...createInventoryActions(() => officeClient),
}));
