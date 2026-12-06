import type { EconomyPort } from '../../../kernel/contracts/EconomyPort';
import type { ProfileDraft } from '../../../kernel/contracts/OfficeTransaction';
import type { EmployeeId } from '../../../kernel/types/actor';
import type { WalletTransaction } from '../../../kernel/types/economy';
import { appendTransaction } from '../domain/wallet';

export function createEconomyPort(draft: ProfileDraft): EconomyPort {
  function apply(actorId: EmployeeId, transaction: WalletTransaction, delta: number): void {
    if (!Number.isSafeInteger(transaction.amount) || transaction.amount < 0) {
      throw new Error('Wallet transaction amount must be a non-negative safe integer');
    }
    const profile = draft.read(actorId);
    if (!Number.isSafeInteger(profile.walletBalance) || profile.walletBalance < 0) {
      throw new Error('Wallet balance is invalid');
    }
    const balance = profile.walletBalance + delta;
    if (!Number.isSafeInteger(balance) || balance < 0) {
      throw new Error(
        balance < 0 ? 'Wallet debit exceeds available balance' : 'Wallet balance exceeds safe integer range',
      );
    }
    draft.write(actorId, {
      ...profile,
      walletBalance: balance,
      transactions: appendTransaction(profile.transactions, transaction),
    });
  }

  return {
    balance: (actorId) => draft.read(actorId).walletBalance,
    debit: (actorId, transaction) => apply(actorId, transaction, -transaction.amount),
    credit: (actorId, transaction) => apply(actorId, transaction, transaction.amount),
  };
}
