import type { EmployeeId } from '../types/actor';
import type { WalletTransaction } from '../types/economy';

export interface RewardGrant {
  amount: number;
  source: WalletTransaction['source'];
  labelVi: string;
  idempotencyKey: string;
  occurredAt: number;
}

export interface RewardPort {
  grant(actorId: EmployeeId, reward: RewardGrant): void;
}
