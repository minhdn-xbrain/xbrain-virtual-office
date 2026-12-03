import type { EconomyPort } from '../../../kernel/contracts/EconomyPort';
import type { ProfileDraft } from '../../../kernel/contracts/OfficeTransaction';
import type { EmployeeId } from '../../../kernel/types/actor';
import type { WalletTransaction } from '../../../kernel/types/economy';
import { appendTransaction } from '../domain/wallet';

export function createEconomyPort(draft: ProfileDraft): EconomyPort {
  function apply(actorId: EmployeeId, transaction: WalletTransaction, delta: number): void {
    const profile = draft.read(actorId);
    const balance = Math.floor(profile.walletBalance + delta);
    if (balance < 0) throw new Error('Wallet debit exceeds available balance');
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
