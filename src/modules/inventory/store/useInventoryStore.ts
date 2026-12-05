import type { CatalogPublishRequest, CatalogRevision } from '../../../kernel/types/catalogManagement';
import { create } from 'zustand';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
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
  catalogRevisions: readonly CatalogRevision[];
  catalogDrafts: readonly CatalogPublishRequest[];
  inventoryAssets: readonly InventoryAsset[];
  equippedPet: EquippedPetLoadout | null;
  protectedCatalogItemIds: readonly string[];
  favoriteCatalogItemIds: readonly string[];
  quickbarItemIds: readonly string[];
  selectedItemId: string | null;
  reservations: ReadonlyMap<string, number>;
}

export const useInventoryStore = create<InventoryState>(() => ({
  inventory: [],
  catalogRevisions: [],
  catalogDrafts: [],
  inventoryAssets: [],
  equippedPet: null,
  protectedCatalogItemIds: [],
  favoriteCatalogItemIds: [],
  quickbarItemIds: [],
  selectedItemId: null,
  reservations: new Map(),

  ...createInventoryActions(() => officeClient),
}));
