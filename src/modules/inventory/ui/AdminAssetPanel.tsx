import { useMemo, useState, type FormEvent } from 'react';
import type { AssetAdminRequest, AssetInspection } from '../../../kernel/types/assetAdministration';
import { MAX_SHOP_PURCHASE_QUANTITY } from '../../../kernel/types/inventory';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { getItemDefinition, officeCatalog } from '../domain/itemCatalog';
import { useInventoryStore } from '../store/useInventoryStore';

const field = `mt-1 block min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 ${FOCUS_RING}`;
const actionButton = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`;
const primaryButton = `min-h-9 rounded-lg bg-[#223042] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`;

export function AdminAssetPanel() {
  const apply = useInventoryStore((state) => state.adminAssetAction);
  const catalogRevisions = useInventoryStore((state) => state.catalogRevisions);
  const catalog = useMemo(() => officeCatalog(catalogRevisions), [catalogRevisions]);
  const [username, setUsername] = useState('');
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<AssetAdminRequest['action']>('inspect');
  const [itemId, setItemId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [resultText, setResultText] = useState('');
  const [inspection, setInspection] = useState<AssetInspection | undefined>();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (
      busy ||
      !username.trim() ||
      reason.trim().length < 3 ||
      (action === 'grant' && !itemId) ||
      (action === 'revoke' && !assetId)
    )
      return;
    const payload: AssetAdminRequest =
      action === 'grant'
        ? { username, reason, action, itemId, quantity }
        : action === 'revoke'
          ? { username, reason, action, assetId }
          : { username, reason, action };
    setResultText('');
    setBusy(true);
    try {
      const result = await apply(payload);
      if (result.ok) {
        setInspection('inspection' in result ? result.inspection : undefined);
        if (action !== 'inspect')
          setResultText(`Đã ${action === 'grant' ? 'cấp' : 'thu hồi'} tài sản cho @${username.trim()}.`);
      } else setResultText('Thao tác chưa hoàn tất. Kiểm tra tài khoản, tài sản và lý do.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5">
      <h3 className="text-sm font-semibold text-slate-900">Kiểm kê, cấp và thu hồi tài sản</h3>
      <p className="text-xs text-slate-600">
        Mọi thao tác yêu cầu lý do và được ghi vào nhật ký. Không thể thu hồi tài sản đang nằm trong ký quỹ.
      </p>
      <form onSubmit={(event) => void submit(event)} className="space-y-2.5">
        <label className="block text-xs font-semibold text-slate-700">
          Tên đăng nhập nhân viên
          <input
            className={field}
            value={username}
            maxLength={80}
            required
            onChange={(event) => {
              setUsername(event.target.value);
              setInspection(undefined);
              setAssetId('');
            }}
          />
        </label>
        <label className="block text-xs font-semibold text-slate-700">
          Lý do
          <textarea
            className={field}
            value={reason}
            minLength={3}
            maxLength={240}
            required
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <label className="block text-xs font-semibold text-slate-700">
          Thao tác
          <select
            className={field}
            value={action}
            onChange={(event) => setAction(event.target.value as AssetAdminRequest['action'])}
          >
            <option value="inspect">Kiểm kê</option>
            <option value="grant">Cấp vật phẩm</option>
            <option value="revoke">Thu hồi tài sản</option>
          </select>
        </label>
        {action === 'grant' && (
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs font-semibold text-slate-700">
              Vật phẩm
              <select className={field} required value={itemId} onChange={(event) => setItemId(event.target.value)}>
                <option value="">Chọn vật phẩm</option>
                {catalog.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nameVi}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Số lượng
              <input
                className={field}
                type="number"
                min={1}
                max={MAX_SHOP_PURCHASE_QUANTITY}
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
              />
            </label>
          </div>
        )}
        {action === 'revoke' && (
          <label className="block text-xs font-semibold text-slate-700">
            ID lô hoặc bản thể
            <input
              className={field}
              value={assetId}
              required
              maxLength={180}
              onChange={(event) => setAssetId(event.target.value)}
            />
          </label>
        )}
        {action !== 'inspect' && username.trim() && (
          <p className="rounded-lg bg-office-surface px-3 py-2 text-sm text-slate-800">
            {action === 'grant'
              ? `Cấp ${quantity} × ${catalog.find((item) => item.id === itemId)?.nameVi ?? 'vật phẩm đã chọn'} vào kho @${username.trim()}.`
              : `Thu hồi ${assetId || 'lô hoặc bản thể đã chọn'} khỏi kho @${username.trim()}.`}
          </p>
        )}
        <button type="submit" className={primaryButton} disabled={busy}>
          {action === 'inspect' ? 'Xem kho nhân viên' : action === 'grant' ? 'Xác nhận cấp' : 'Xác nhận thu hồi'}
        </button>
      </form>
      {resultText && (
        <p role="status" className="text-sm text-slate-800">
          {resultText}
        </p>
      )}
      {inspection && (
        <section className="space-y-2 border-t border-slate-200 pt-2">
          <h4 className="text-sm font-semibold text-slate-900">Kho của {inspection.displayName}</h4>
          <ul className="space-y-1 text-xs">
            {inspection.assets.map((asset) => (
              <li key={asset.assetId} className="flex flex-wrap items-center gap-2 border-b border-slate-100 pb-1">
                <span>
                  {getItemDefinition(asset.itemId, catalogRevisions)?.nameVi ?? asset.itemId} × {asset.quantity} ·{' '}
                  {asset.source}
                  {asset.enhancement ? ` · +${asset.enhancement}` : ''}
                </span>
                <code className="break-all">{asset.assetId}</code>
                <button
                  type="button"
                  className={actionButton}
                  disabled={asset.kind === 'entitlement'}
                  onClick={() => {
                    setAction('revoke');
                    setAssetId(asset.assetId);
                  }}
                >
                  Chọn để thu hồi
                </button>
              </li>
            ))}
          </ul>
          <details className="text-xs">
            <summary className="cursor-pointer font-medium text-slate-700">
              Tham chiếu đơn, quà, trao đổi và chợ
            </summary>
            <ul className="space-y-1 break-all">
              {inspection.openGiftReferences.map((row) => (
                <li key={row.id}>
                  {row.trade ? 'Đề nghị trao đổi' : 'Quà đang giữ'}: {row.id}
                </li>
              ))}
              {inspection.openListings.map((row) => (
                <li key={row.id}>
                  Tin đang giữ: {row.id} · {row.itemId} × {row.quantity}
                </li>
              ))}
              {inspection.orderIds.map((id) => (
                <li key={id}>Đơn hàng: {id}</li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </section>
  );
}
