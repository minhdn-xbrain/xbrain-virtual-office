import { useState, type FormEvent } from 'react';
import type { AssetAdminRequest, AssetInspection } from '../../../kernel/types/assetAdministration';
import { MAX_SHOP_PURCHASE_QUANTITY } from '../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { getCatalogItemById, ITEM_CATALOG } from '../domain/itemCatalog';
import { useInventoryStore } from '../store/useInventoryStore';

const field = `block w-full rounded border border-slate-300 p-2 text-sm ${FOCUS_RING}`;
const actionButton = `rounded border border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-50 ${FOCUS_RING}`;

export function AdminAssetPanel() {
  const apply = useInventoryStore((state) => state.adminAssetAction);
  const [username, setUsername] = useState('');
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<AssetAdminRequest['action']>('inspect');
  const [itemId, setItemId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [inspection, setInspection] = useState<AssetInspection | undefined>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !username.trim() || reason.trim().length < 3 || (action === 'grant' && !itemId) || (action === 'revoke' && !assetId)) return;
    const payload: AssetAdminRequest = action === 'grant' ? { username, reason, action, itemId, quantity }
      : action === 'revoke' ? { username, reason, action, assetId } : { username, reason, action };
    setBusy(true);
    try {
      const result = await apply(payload);
      if (result.ok) setInspection('inspection' in result ? result.inspection : undefined);
    } finally { setBusy(false); }
  };
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
      <h3 className="text-sm font-semibold">Kiểm kê, cấp và thu hồi tài sản</h3>
      <p className="text-xs">Mọi thao tác yêu cầu lý do và được ghi vào nhật ký. Không thể thu hồi tài sản đang nằm trong ký quỹ.</p>
      <form onSubmit={(event) => void submit(event)} className="space-y-2">
        <label className="text-sm">Tên đăng nhập nhân viên<input className={field} value={username} maxLength={80} required
          onChange={(event) => { setUsername(event.target.value); setInspection(undefined); setAssetId(''); }} /></label>
        <label className="text-sm">Lý do<textarea className={field} value={reason} minLength={3} maxLength={240} required onChange={(event) => setReason(event.target.value)} /></label>
        <label className="text-sm">Thao tác<select className={field} value={action} onChange={(event) => setAction(event.target.value as AssetAdminRequest['action'])}>
          <option value="inspect">Kiểm kê</option><option value="grant">Cấp vật phẩm</option><option value="revoke">Thu hồi tài sản</option>
        </select></label>
        {action === 'grant' && <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">Vật phẩm<select className={field} required value={itemId} onChange={(event) => setItemId(event.target.value)}>
            <option value="">Chọn vật phẩm</option>{ITEM_CATALOG.map((item) => <option key={item.id} value={item.id}>{item.nameVi}</option>)}
          </select></label>
          <label className="text-sm">Số lượng<input className={field} type="number" min={1} max={MAX_SHOP_PURCHASE_QUANTITY}
            value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label>
        </div>}
        {action === 'revoke' && <label className="text-sm">ID lô hoặc bản thể<input className={field} value={assetId} required maxLength={180} onChange={(event) => setAssetId(event.target.value)} /></label>}
        <button type="submit" className={actionButton} disabled={busy}>{action === 'inspect' ? 'Xem kho nhân viên' : action === 'grant' ? 'Xác nhận cấp' : 'Xác nhận thu hồi'}</button>
      </form>
      {inspection && <section className="space-y-2 border-t border-slate-200 pt-2">
        <h4 className="text-sm font-semibold">Kho của {inspection.displayName}</h4>
        <ul className="space-y-1 text-xs">
          {inspection.assets.map((asset) => <li key={asset.assetId} className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-1">
            <span>{getCatalogItemById(asset.itemId)?.nameVi ?? asset.itemId} × {asset.quantity} · {asset.source}{asset.enhancement ? ` · +${asset.enhancement}` : ''}</span>
            <code className="break-all">{asset.assetId}</code>
            <button type="button" className={actionButton} disabled={asset.kind === 'entitlement'} onClick={() => { setAction('revoke'); setAssetId(asset.assetId); }}>Chọn để thu hồi</button>
          </li>)}
        </ul>
        <details className="text-xs">
          <summary>Tham chiếu đơn, quà, trao đổi và chợ</summary>
          <ul className="space-y-1 break-all">
            {inspection.openGiftReferences.map((row) => <li key={row.id}>{row.trade ? 'Đề nghị trao đổi' : 'Quà đang giữ'}: {row.id}</li>)}
            {inspection.openListings.map((row) => <li key={row.id}>Tin đang giữ: {row.id} · {row.itemId} × {row.quantity}</li>)}
            {inspection.orderIds.map((id) => <li key={id}>Đơn hàng: {id}</li>)}
          </ul>
        </details>
      </section>}
    </section>
  );
}
