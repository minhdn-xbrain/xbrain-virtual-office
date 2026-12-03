import { useWalletStore } from '../store/useWalletStore';

export function TransactionHistory() {
  const transactions = useWalletStore((state) => state.transactions);
  return (
    <div className="space-y-2" data-testid="transaction-history-list">
      {transactions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
          Chưa có giao dịch nào. Hãy chơi mini-game hoặc hoàn thành nhiệm vụ để nhận OC!
        </div>
      ) : (
        transactions.map((tx) => (
          <div
            key={tx.id}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5"
          >
            <div>
              <div className="text-xs font-semibold text-slate-900">{tx.labelVi}</div>
              <div className="text-[11px] text-slate-600">
                {new Date(tx.createdAt).toLocaleTimeString('vi-VN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            </div>
            <span
              className={`text-xs font-bold ${
                tx.type === 'earn' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {tx.type === 'earn' ? `+${tx.amount}` : `-${tx.amount}`} OC
            </span>
          </div>
        ))
      )}
    </div>
  );
}
