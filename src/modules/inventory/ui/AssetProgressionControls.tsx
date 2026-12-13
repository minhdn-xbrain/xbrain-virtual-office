import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpCircle, Recycle } from 'lucide-react';
import type { InventoryAsset } from '../../../kernel/types/inventoryAsset';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { OfficeConfirmation } from '../../../ui/shared/OfficeConfirmation';
import { getItemDefinition } from '../domain/itemCatalog';
import { MAX_ENHANCEMENT_LEVEL, POLISHING_MATERIAL_ID, recycleYield, upgradeCost } from '../domain/assetProgression';
import { useInventoryStore } from '../store/useInventoryStore';

const secondaryAction = `inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`;
const confirmPrimary = `inline-flex min-h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-[#223042] px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-[#192433] disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`;
const cancelAction = `inline-flex min-h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 ${FOCUS_RING}`;

function enhancementTierLabel(level: number) {
  return level === 10
    ? 'Tuyệt phẩm'
    : level >= 7
      ? 'Hiệu ứng cao cấp'
      : level >= 4
        ? 'Hiệu ứng trang trí'
        : 'Biến thể ngoại hình';
}

function enhancementPreviewTone(level: number) {
  return level === 10
    ? 'border-amber-300 bg-amber-50 text-amber-950'
    : level >= 7
      ? 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-950'
      : level >= 4
        ? 'border-blue-300 bg-blue-50 text-blue-950'
        : 'border-emerald-300 bg-emerald-50 text-emerald-950';
}

export function AssetProgressionControls({
  asset,
  protectedItem,
  walletBalance,
  reserved,
}: {
  asset: InventoryAsset;
  protectedItem: boolean;
  walletBalance: number;
  reserved: boolean;
}) {
  const [review, setReview] = useState<'enhance' | 'recycle' | null>(null);
  const [busy, setBusy] = useState(false);
  const reviewOpener = useRef<HTMLButtonElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (review) cancelRef.current?.focus();
  }, [review]);
  const dismissReview = () => {
    setReview(null);
    reviewOpener.current?.focus({ preventScroll: true });
  };

  const enhance = useInventoryStore((state) => state.enhanceAsset);
  const recycle = useInventoryStore((state) => state.recycleAsset);
  const catalogRevisions = useInventoryStore((state) => state.catalogRevisions);
  const material = useInventoryStore(
    (state) => state.inventory.find((entry) => entry.itemId === POLISHING_MATERIAL_ID)?.quantity ?? 0,
  );
  const materialProtected = useInventoryStore((state) => state.protectedCatalogItemIds.includes(POLISHING_MATERIAL_ID));

  useEffect(() => {
    setReview(null);
  }, [asset.assetId, asset.enhancement]);

  const definition = getItemDefinition(asset.itemId, catalogRevisions);
  if (asset.kind !== 'instance' || !definition?.capabilities.enhance) return null;

  const quote = upgradeCost(asset.enhancement);
  const blocked = protectedItem || reserved || busy;
  const blockedReason = protectedItem
    ? 'Vật phẩm đang được bảo vệ. Bỏ bảo vệ để nâng cấp hoặc tái chế.'
    : reserved
      ? 'Đang sử dụng trên bàn hoặc trang bị. Hãy gỡ ra trước.'
      : undefined;

  const confirm = async () => {
    if (!review || blocked) return;
    setBusy(true);
    try {
      if (await (review === 'enhance' ? enhance : recycle)(asset.assetId, asset.enhancement)) {
        setReview(null);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={secondaryAction}
          disabled={blocked || !quote}
          title={
            !quote
              ? `Đã đạt cấp tối đa (+${MAX_ENHANCEMENT_LEVEL})`
              : (blockedReason ?? 'Xem chi phí nâng cấp vật phẩm')
          }
          data-testid="inventory-upgrade-btn"
          onClick={(event) => {
            reviewOpener.current = event.currentTarget;
            setReview((prev) => (prev === 'enhance' ? null : 'enhance'));
          }}
        >
          <ArrowUpCircle className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
          <span>{quote ? 'Nâng cấp' : `Tối đa +${MAX_ENHANCEMENT_LEVEL}`}</span>
        </button>

        {definition.capabilities.recycle && (
          <button
            type="button"
            className={secondaryAction}
            disabled={blocked}
            title={blockedReason ?? 'Tái chế bản thể này thành bộ đánh bóng'}
            data-testid="inventory-recycle-btn"
            onClick={(event) => {
              reviewOpener.current = event.currentTarget;
              setReview((prev) => (prev === 'recycle' ? null : 'recycle'));
            }}
          >
            <Recycle className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Tái chế</span>
          </button>
        )}
      </div>

      {review === 'enhance' && quote && (
        <div
          role="group"
          aria-label="Xem lại nâng cấp"
          data-testid="inventory-upgrade-review"
          className="min-w-0 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700"
        >
          <p
            className={`rounded-md border px-2 py-1 text-xs font-semibold ${enhancementPreviewTone(asset.enhancement + 1)}`}
          >
            Xem trước Cấp +{asset.enhancement + 1} · {enhancementTierLabel(asset.enhancement + 1)}
          </p>
          <p className="leading-relaxed">
            Cần <strong className="font-mono-num text-slate-900">{quote.material}</strong> bộ đánh bóng (hiện có{' '}
            <span className="font-mono-num">{material}</span>) và{' '}
            <strong className="font-mono-num text-slate-900">{quote.coins.toLocaleString('vi-VN')} OC</strong> (hiện có{' '}
            <span className="font-mono-num">{walletBalance.toLocaleString('vi-VN')} OC</span>).
          </p>
          {materialProtected && (
            <p className="font-medium text-amber-800">Nguyên liệu bộ đánh bóng đang được bảo vệ.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={confirmPrimary}
              disabled={blocked || materialProtected || material < quote.material || walletBalance < quote.coins}
              onClick={() => void confirm()}
            >
              Xác nhận nâng cấp
            </button>
            <button ref={cancelRef} type="button" className={cancelAction} disabled={busy} onClick={dismissReview}>
              Hủy
            </button>
          </div>
        </div>
      )}

      {review === 'recycle' && (
        <OfficeConfirmation
          label={`Xem lại tái chế ${definition.nameVi}`}
          confirmLabel="Xác nhận tái chế"
          testId="inventory-recycle-review"
          busy={busy}
          confirmDisabled={blocked}
          onConfirm={() => void confirm()}
          onCancel={dismissReview}
        >
          Tái chế sẽ mất vĩnh viễn bản thể {definition.nameVi} và nhận{' '}
          <strong className="font-mono-num">{recycleYield(definition.rank)}</strong> bộ đánh bóng.
        </OfficeConfirmation>
      )}
    </div>
  );
}
