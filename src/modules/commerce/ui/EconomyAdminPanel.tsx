import { useEffect, useState, type FormEvent } from 'react';
import { DEFAULT_COMMERCE_POLICY } from '../../../kernel/types/economy';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { useCommerceStore } from '../store/useCommerceStore';

export function EconomyAdminPanel({ refresh }: { refresh: () => Promise<void> }) {
  const policy = useCommerceStore((state) => state.commercePolicy);
  const metrics = useCommerceStore((state) => state.commerceMetrics);
  const save = useCommerceStore((state) => state.saveCommercePolicy);
  const [draft, setDraft] = useState(policy);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => setDraft(policy), [policy]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const ok = await save(draft);
      setNotice(ok ? 'Đã lưu chính sách và ghi vào nhật ký.' : 'Chưa lưu được; kiểm tra thiết lập hoặc làm mới.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
      <summary className="cursor-pointer font-semibold text-slate-900">Kinh tế và báo cáo</summary>
      <div className="space-y-3 pt-3">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600">Tổng hợp 30 ngày</h4>
        {metrics ? (
          <>
            {metrics.boundedHistory && (
              <p className="text-xs text-slate-600">Local chỉ tổng hợp lịch sử còn lưu trên máy này.</p>
            )}
            <dl className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
              <dt className="text-slate-600">Đơn hàng cửa hàng</dt>
              <dd className="font-semibold text-slate-900">{metrics.orders}</dd>
              <dt className="text-slate-600">Chi mua hàng và quà</dt>
              <dd className="font-semibold text-slate-900">{metrics.shopCoins} OC</dd>
              <dt className="text-slate-600">Quà đã gửi</dt>
              <dd className="font-semibold text-slate-900">{metrics.gifts}</dd>
              <dt className="text-slate-600">Hoàn tiền quà</dt>
              <dd className="font-semibold text-slate-900">{metrics.refunds} OC</dd>
              <dt className="text-slate-600">Giao dịch chợ</dt>
              <dd className="font-semibold text-slate-900">{metrics.marketSales}</dd>
              <dt className="text-slate-600">Phí chợ đã thu</dt>
              <dd className="font-semibold text-slate-900">{metrics.marketFees} OC</dd>
            </dl>
          </>
        ) : (
          <p className="text-xs text-slate-600">Làm mới để tải báo cáo.</p>
        )}
        <button
          type="button"
          className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 ${FOCUS_RING}`}
          onClick={() => void refresh().catch(() => setNotice('Chưa tải lại được.'))}
        >
          Làm mới báo cáo
        </button>
        <form className="grid gap-2.5" onSubmit={(event) => void submit(event)}>
          {(
            [
              ['marketFeePercent', 'Phí tin đăng mới (%)', 0, 15],
              ['giftLifetimeDays', 'Hạn nhận quà mới (ngày)', 1, 90],
              ['gestureReward', 'Xu thưởng xã giao', 0, 10],
              ['rewardedGesturesPerDay', 'Tối đa lượt thưởng mỗi ngày', 0, 5],
            ] as const
          ).map(([key, label, min, max]) => (
            <label key={key} className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">
              <span>{label}</span>
              <input
                className={`min-h-9 w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm text-slate-900 ${FOCUS_RING}`}
                type="number"
                required
                min={min}
                max={max}
                value={draft[key] ?? DEFAULT_COMMERCE_POLICY[key]}
                onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })}
              />
            </label>
          ))}
          <p className="text-xs text-slate-600">
            Phí tin và hạn của quà đã gửi không đổi. Thưởng xã giao tối đa một lần cho mỗi người nhận trong ngày; gửi
            tài sản riêng không sinh xu.
          </p>
          <button
            type="submit"
            disabled={busy}
            className={`min-h-9 w-fit rounded-lg bg-[#223042] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`}
          >
            Lưu chính sách
          </button>
        </form>
        <p aria-live="polite" className="text-xs text-slate-700">
          {notice}
        </p>
      </div>
    </details>
  );
}
