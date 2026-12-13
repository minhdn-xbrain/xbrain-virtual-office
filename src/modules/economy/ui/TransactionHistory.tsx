import type { WalletTransaction } from '../../../kernel/types/economy';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { useWalletStore } from '../store/useWalletStore';

export function TransactionHistory({
  receiptAction,
}: {
  receiptAction?: (transaction: WalletTransaction) => (() => void) | undefined;
}) {
  const transactions = useWalletStore((state) => state.transactions);
  return (
    <section aria-label="Biến động Office Coins" className="space-y-2" data-testid="transaction-history-list">
      <h3 className="text-base font-semibold text-office-ink">Biến động Office Coins</h3>
      {transactions.length === 0 ? (
        <p className="py-2 text-sm text-slate-600">
          Chưa có giao dịch nào. Hãy chơi mini-game hoặc hoàn thành nhiệm vụ để nhận OC!
        </p>
      ) : (
        transactions.map((tx) => {
          const openReceipt = receiptAction?.(tx);
          return (
            <div key={tx.id} className="flex items-start justify-between gap-2 border-b border-office-border px-1 py-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900">{tx.labelVi}</div>
                <div className="text-xs text-slate-600">
                  {new Date(tx.createdAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}
                </div>
                {openReceipt && (
                  <button
                    type="button"
                    className={`block min-h-8 rounded px-0.5 text-xs underline ${FOCUS_RING}`}
                    onClick={openReceipt}
                  >
                    Xem hóa đơn
                  </button>
                )}
              </div>
              <span
                className={`shrink-0 text-xs font-bold ${tx.type === 'earn' ? 'text-emerald-700' : 'text-rose-700'}`}
              >
                {tx.type === 'earn' ? '+' : '-'}
                {tx.amount} OC
              </span>
            </div>
          );
        })
      )}
    </section>
  );
}
