import type { EmployeeId, ItemId } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export interface AssetLock {
  assetId: string;
  itemId: ItemId;
  ownerId: EmployeeId;
  purpose: 'desk-placement' | 'marketplace-listing' | 'trade';
  referenceId: string;
  expiresAt?: number;
}
