import { useState, type FormEvent } from 'react';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { useCommerceStore } from '../store/useCommerceStore';

export function MarketModerationPanel() {
  const listings = useCommerceStore((state) => state.marketListings);
  const moderate = useCommerceStore((state) => state.moderateMarketItem);
  const [listingId, setListing] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; itemName: string }>();
  const openListings = listings.filter((listing) => listing.status === 'open');
  const selected = openListings.find((listing) => listing.id === listingId);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected || reason.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      const ok = await moderate(selected.id, reason.trim());
      setResult({ ok: Boolean(ok), itemName: selected.itemName });
      if (ok) {
        setListing('');
        setReason('');
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-label="Kiểm duyệt chợ" className="max-w-xl space-y-3 text-sm">
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-emerald-800' : 'text-rose-800'}>
          {result.ok
            ? `Đã gỡ tin ${result.itemName} và trả vật phẩm.`
            : `Chưa gỡ được tin ${result.itemName}. Kiểm tra tin và thử lại.`}
        </p>
      )}
      {!openListings.length && <p className="text-slate-600">Không có tin đăng đang mở.</p>}
      <form className="space-y-2.5" onSubmit={(event) => void submit(event)}>
        <label className="block text-xs font-semibold text-slate-700">
          Tin đang mở
          <select
            required
            className={`mt-1 block min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 ${FOCUS_RING}`}
            value={listingId}
            onChange={(event) => setListing(event.target.value)}
          >
            <option value="">Chọn tin đăng</option>
            {openListings.map((listing) => (
              <option key={listing.id} value={listing.id}>
                {listing.itemName} · {listing.sellerName} · {listing.price} OC
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs font-semibold text-slate-700">
          Lý do kiểm duyệt
          <textarea
            required
            minLength={3}
            maxLength={240}
            className={`mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900 ${FOCUS_RING}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {selected && (
          <p className="text-xs text-slate-600">
            Gỡ tin {selected.itemName} và trả vật phẩm về kho của {selected.sellerName}. Lý do được ghi vào nhật ký quản
            trị.
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !selected || reason.trim().length < 3}
          className={`min-h-9 rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50 ${FOCUS_RING}`}
        >
          {busy ? 'Đang gỡ tin…' : 'Xác nhận gỡ tin và trả vật phẩm'}
        </button>
      </form>
    </section>
  );
}
