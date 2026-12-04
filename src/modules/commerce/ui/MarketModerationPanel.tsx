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
    try { if (await moderate(listingId, reason)) { setListing(''); setReason(''); } }
    finally { setBusy(false); }
  };
  return <details className="rounded border p-3 text-sm">
    <summary className="cursor-pointer font-semibold">Kiểm duyệt chợ</summary>
    <form className="mt-2 space-y-2" onSubmit={(event) => void submit(event)}>
      <label className="block">Tin đang mở<select required className={`block w-full rounded border p-1 ${FOCUS_RING}`} value={listingId}
        onChange={(event) => setListing(event.target.value)}>
        <option value="">Chọn tin đăng</option>{listings.filter((listing) => listing.status === 'open').map((listing) =>
          <option key={listing.id} value={listing.id}>{listing.itemName} · {listing.sellerName} · {listing.price} OC</option>)}
      </select></label>
      <label className="block">Lý do kiểm duyệt<textarea required minLength={3} maxLength={240}
        className={`block w-full rounded border p-1 ${FOCUS_RING}`} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
      <p className="text-xs">Vật phẩm giữ hộ được trả về đúng kho người bán. Lý do được ghi vào nhật ký quản trị.</p>
      <button type="submit" disabled={busy || !listingId || reason.trim().length < 3}
        className={`rounded border px-2 py-1 disabled:opacity-50 ${FOCUS_RING}`}>Xác nhận gỡ tin và trả vật phẩm</button>
    </form>
  </details>;
}
