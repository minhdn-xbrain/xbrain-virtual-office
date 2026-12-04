import { useEffect, useState, type FormEvent } from 'react';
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
    } finally { setBusy(false); }
  };
  return <details className="rounded border p-3 text-sm">
    <summary className="cursor-pointer font-semibold">Kinh tế và báo cáo</summary>
    <div className="space-y-2 pt-2">
      <h4 className="font-medium">Tổng hợp 30 ngày</h4>
      {metrics ? <>
        {metrics.boundedHistory && <p className="text-xs">Local chỉ tổng hợp lịch sử còn lưu trên máy này.</p>}
        <dl className="grid grid-cols-2 gap-1 text-xs">
          <dt>Đơn hàng cửa hàng</dt><dd>{metrics.orders}</dd>
          <dt>Chi mua hàng và quà</dt><dd>{metrics.shopCoins} OC</dd>
          <dt>Quà đã gửi</dt><dd>{metrics.gifts}</dd>
          <dt>Hoàn tiền quà</dt><dd>{metrics.refunds} OC</dd>
          <dt>Giao dịch chợ</dt><dd>{metrics.marketSales}</dd>
          <dt>Phí chợ đã thu</dt><dd>{metrics.marketFees} OC</dd>
        </dl>
      </> : <p className="text-xs">Làm mới để tải báo cáo.</p>}
      <button type="button" className={`rounded border px-2 py-1 ${FOCUS_RING}`}
        onClick={() => void refresh().catch(() => setNotice('Chưa tải lại được.'))}>Làm mới báo cáo</button>
      <form className="grid gap-1" onSubmit={(event) => void submit(event)}>
        {([['marketFeePercent', 'Phí tin đăng mới (%)', 0, 15], ['giftLifetimeDays', 'Hạn nhận quà mới (ngày)', 1, 90],
          ['gestureReward', 'Xu thưởng xã giao', 0, 10], ['rewardedGesturesPerDay', 'Tối đa lượt thưởng mỗi ngày', 0, 5]] as const).map(([key, label, min, max]) => <label key={key}>{label}
          <input className={`ml-2 w-16 rounded border p-1 ${FOCUS_RING}`} type="number" required min={min} max={max} value={draft[key] ?? 30}
            onChange={(event) => setDraft({ ...draft, [key]: Number(event.target.value) })} />
        </label>)}
        <p className="text-xs">Phí tin và hạn của quà đã gửi không đổi. Thưởng xã giao tối đa một lần cho mỗi người nhận trong ngày; gửi tài sản riêng không sinh xu.</p>
        <button type="submit" disabled={busy} className={`w-fit rounded border px-2 py-1 ${FOCUS_RING}`}>Lưu chính sách</button>
      </form>
      <p aria-live="polite">{notice}</p>
    </div>
  </details>;
}
