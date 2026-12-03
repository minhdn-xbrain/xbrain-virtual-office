import type { EmployeeId, ItemId } from '../../../kernel/types/actor';

// TODO(future) Wire these contracts when the feature is implemented.
export type LootReward = { amountOc: number } | { itemId: ItemId; quantity: number };

export interface LootTable {
  id: string;
  version: number;
  entries: ReadonlyArray<{ weight: number; reward: LootReward }>;
}

export interface RewardInboxEntry {
  id: string;
  recipientId: EmployeeId;
  reward: LootReward;
  claimedAt?: number;
}
