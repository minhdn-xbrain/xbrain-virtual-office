import { useState } from 'react';
import type { CatalogItem } from '../../kernel/types/inventory';
import { FOCUS_RING } from '../hud/hudTheme';
import { ItemRankBadge } from '../hud/ItemRankBadge';
import { ENHANCEMENT_PREVIEW_TIERS } from './catalogPreviewNavigation';
import { VoxelPreviewStage } from './VoxelPreviewStage';

export default function ItemModelPreview({
  item,
  enhancement,
  avatarPresetId,
  onClose,
}: {
  item: CatalogItem;
  enhancement?: number;
  avatarPresetId: string;
  onClose?: () => void;
}) {
  const [level, setLevel] = useState(enhancement ?? 0);

  return (
    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5" data-testid="item-model-preview">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="text-slate-900">{item.nameVi}</strong>
          <ItemRankBadge rank={item.rank} />
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className={`min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 ${FOCUS_RING}`}
          >
            Đóng mô hình
          </button>
        )}
      </div>
      <VoxelPreviewStage
        item={item}
        enhancementLevel={item.deskPlaceable ? level : 0}
        avatarPresetId={avatarPresetId}
        stageHeightClass="h-52"
      />
      {item.deskPlaceable && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
          <span className="font-semibold">Bậc nâng cấp:</span>
          {ENHANCEMENT_PREVIEW_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setLevel(tier)}
              className={`min-h-7 rounded-md border px-2 text-xs font-semibold ${FOCUS_RING} ${
                level === tier
                  ? 'border-[#223042] bg-[#223042] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              +{tier}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
