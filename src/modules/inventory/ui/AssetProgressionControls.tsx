import { useState } from 'react';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { getItemDefinition } from '../domain/itemCatalog';
import { POLISHING_MATERIAL_ID, recycleYield, upgradeCost } from '../domain/assetProgression';
import { useInventoryStore } from '../store/useInventoryStore';

const control = `rounded border border-slate-300 px-2 py-1 text-xs disabled:opacity-50 ${FOCUS_RING}`;
function enhancementLabel(level: number) {
  return level === 10 ? 'Tuyệt phẩm' : level >= 7 ? 'Hiệu ứng cao cấp' : level >= 4 ? 'Hiệu ứng trang trí' : 'Biến thể ngoại hình';
}
function enhancementClass(level: number) {
  return level === 10 ? 'border-amber-500 bg-amber-100' : level >= 7 ? 'border-fuchsia-500 bg-fuchsia-100' :
    level >= 4 ? 'border-blue-500 bg-blue-100' : 'border-emerald-500 bg-emerald-100';
}

export function AssetProgressionControls({ asset, protectedItem, walletBalance, reserved }: {
  asset: InventoryAsset; protectedItem: boolean; walletBalance: number; reserved: boolean;
}) {
  const [review, setReview] = useState<'enhance' | 'recycle' | null>(null);
  const [busy, setBusy] = useState(false);
  const enhance = useInventoryStore((state) => state.enhanceAsset);
  const recycle = useInventoryStore((state) => state.recycleAsset);
  const material = useInventoryStore((state) => state.inventory.find((entry) => entry.itemId === POLISHING_MATERIAL_ID)?.quantity ?? 0);
  const materialProtected = useInventoryStore((state) => state.protectedCatalogItemIds.includes(POLISHING_MATERIAL_ID));
  const definition = getItemDefinition(asset.itemId);
  if (asset.kind !== 'instance' || !definition?.capabilities.enhance) return null;
  const quote = upgradeCost(asset.enhancement);
  const blocked = protectedItem || reserved || busy;
  const confirm = async () => {
    if (!review || blocked) return;
    setBusy(true);
    try {
      if (await (review === 'enhance' ? enhance : recycle)(asset.assetId, asset.enhancement)) setReview(null);
    } finally { setBusy(false); }
  };
  return (
    <section className="mt-1 space-y-1 border-t border-slate-100 pt-1">
      <p className="text-xs">Cấp nâng cấp: +{asset.enhancement}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={control} disabled={blocked || !quote} onClick={() => setReview('enhance')}>Xem nâng cấp</button>
        <button type="button" className={control} disabled={blocked} onClick={() => setReview('recycle')}>Xem tái chế</button>
      </div>
      {reserved && <p>Đang sử dụng. Hãy gỡ khỏi bàn hoặc bỏ trang bị trước.</p>}
      {protectedItem && <p>Vật phẩm đang được bảo vệ.</p>}
      {review === 'enhance' && quote && (
        <div className="space-y-1">
          <p className={`rounded border p-1.5 ${enhancementClass(asset.enhancement + 1)}`}>Xem trước +{asset.enhancement + 1}: {enhancementLabel(asset.enhancement + 1)}</p>
          <p>Cần {quote.material} bộ đánh bóng và {quote.coins} OC.</p>
          {materialProtected && <p>Nguyên liệu đang được bảo vệ.</p>}
          <button type="button" className={control} disabled={blocked || materialProtected || material < quote.material || walletBalance < quote.coins} onClick={() => void confirm()}>Xác nhận nâng cấp</button>
          <button type="button" className={control} disabled={busy} onClick={() => setReview(null)}>Hủy</button>
        </div>
      )}
      {review === 'recycle' && (
        <div className="space-y-1">
          <p>Tái chế sẽ mất vĩnh viễn bản thể này và nhận {recycleYield(definition.rank)} bộ đánh bóng.</p>
          <button type="button" className={control} disabled={blocked} onClick={() => void confirm()}>Xác nhận tái chế</button>
          <button type="button" className={control} disabled={busy} onClick={() => setReview(null)}>Hủy</button>
        </div>
      )}
    </section>
  );
}
