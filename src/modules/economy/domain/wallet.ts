import type { WalletTransaction } from '../../../kernel/types/economy';

export const INITIAL_WALLET_COINS = 500;
export const MAX_TRANSACTION_HISTORY = 80;

export function appendTransaction(
  existing: WalletTransaction[],
  tx: WalletTransaction,
): WalletTransaction[] {
  const next = [tx, ...existing];
  if (next.length > MAX_TRANSACTION_HISTORY) {
    return next.slice(0, MAX_TRANSACTION_HISTORY);
  }
  return next;
}
