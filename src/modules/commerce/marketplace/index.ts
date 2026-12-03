import type { DeskId, EmployeeId, ItemId } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export interface FixedPriceListing {
  id: string;
  sellerId: EmployeeId;
  assetId: string;
  priceOc: number;
}

export interface TradeOffer {
  id: string;
  from: EmployeeId;
  to: EmployeeId;
  offeredAssets: readonly string[];
  requestedAssets: readonly string[];
}

export interface WishlistEntry {
  employeeId: EmployeeId;
  itemId: ItemId;
}

export type DeskTransfer =
  | { kind: 'swap'; actorId: EmployeeId; deskId: DeskId; desiredDeskId: DeskId }
  | { kind: 'transfer'; actorId: EmployeeId; deskId: DeskId; recipientId: EmployeeId }
  | { kind: 'release'; actorId: EmployeeId; deskId: DeskId };
