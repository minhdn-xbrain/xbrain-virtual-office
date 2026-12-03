import type { EmployeeId } from '../types/actor';
import type { WalletTransaction } from '../types/economy';

export interface EconomyPort {
  balance(actorId: EmployeeId): number;
  debit(actorId: EmployeeId, transaction: WalletTransaction): void;
  credit(actorId: EmployeeId, transaction: WalletTransaction): void;
}
