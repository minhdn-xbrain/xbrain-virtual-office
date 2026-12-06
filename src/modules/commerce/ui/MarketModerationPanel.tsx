import { useState, type FormEvent } from 'react';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { useCommerceStore } from '../store/useCommerceStore';

export function MarketModerationPanel() {
  const listings = useCommerceStore((state) => state.marketListings);
  const moderate = useCommerceStore((state) => state.moderateMarketItem);
  const [listingId, setListing] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!listingId || reason.trim().length < 3 || busy) return;
    setBusy(true);
    try {
      if (await moderate(listingId, reason)) {
        setListing('');
        setReason('');
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm">
      <summary className="cursor-pointer font-semibold text-slate-900">Kiểm duyệt chợ</summary>
      <form className="mt-3 space-y-2.5" onSubmit={(event) => void submit(event)}>
        <label className="block text-xs font-semibold text-slate-700">
          Tin đang mở
          <select
            required
            className={`mt-1 block min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 ${FOCUS_RING}`}
            value={listingId}
            onChange={(event) => setListing(event.target.value)}
          >
            <option value="">Chọn tin đăng</option>
            {listings
              .filter((listing) => listing.status === 'open')
              .map((listing) => (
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
        <p className="text-xs text-slate-600">
          Vật phẩm giữ hộ được trả về đúng kho người bán. Lý do được ghi vào nhật ký quản trị.
        </p>
        <button
          type="submit"
          disabled={busy || !listingId || reason.trim().length < 3}
          className={`min-h-9 rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50 ${FOCUS_RING}`}
        >
          Xác nhận gỡ tin và trả vật phẩm
        </button>
      </form>
    </details>
  );
}
