import type { InventoryAsset } from './inventoryAsset';

interface AssetAdminTarget {
  username: string;
  reason: string;
}
export type AssetAdminRequest = AssetAdminTarget &
  (
    | { action: 'inspect' }
    | { action: 'grant'; itemId: string; quantity: number }
    | { action: 'revoke'; assetId: string }
  );
export interface AssetInspection {
  playerId: string;
  displayName: string;
  assets: InventoryAsset[];
  protectedItemIds: string[];
  openGiftReferences: { id: string; lines: { itemId: string; quantity: number }[]; trade: boolean }[];
  openListings: { id: string; itemId: string; quantity: number }[];
  orderIds: string[];
}
