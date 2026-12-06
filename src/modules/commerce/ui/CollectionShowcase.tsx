import { useEffect, useState, type FormEvent } from 'react';
import type { AchievementId } from '../../../kernel/types/activity';
import type { InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { SHOWCASE_MAX_ASSETS, type ShowcasePreference } from '../../../kernel/types/showcase';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { useCommerceStore } from '../store/useCommerceStore';

const defaults: ShowcasePreference = { visible: false, assetIds: [], badgeId: null };
const control = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`;
const primaryControl = `min-h-9 rounded-lg bg-[#223042] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`;

export function CollectionShowcase({
  actorId,
  canEdit,
  assets,
  badgeIds,
  badgeLabel,
  findItem,
  refresh,
}: {
  actorId?: string;
  canEdit: boolean;
  assets: readonly InventoryAsset[];
  badgeIds: readonly AchievementId[];
  badgeLabel: (id: AchievementId) => string;
  findItem: (id: string) => ItemDefinition | undefined;
  refresh: () => Promise<void>;
}) {
  const stored = useCommerceStore((state) => state.showcase);
  const save = useCommerceStore((state) => state.saveShowcase);
  const publicCards = useCommerceStore((state) => state.publicShowcases);
  const [draft, setDraft] = useState(stored ?? defaults);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => {
    setDraft(stored ?? defaults);
  }, [stored]);
  useEffect(() => {
    void refresh().catch(() => setStatus('Chưa tải được trưng bày của đồng nghiệp.'));
  }, [refresh]);

  const choices = assets.filter((asset) => asset.kind !== 'legacy' && findItem(asset.itemId)?.capabilities.showcase);
  const chosen = draft.assetIds.filter((id) => choices.some((asset) => asset.assetId === id));
  const store = async (event: FormEvent) => {
    event.preventDefault();
    if (!canEdit || busy) return;
    setBusy(true);
    try {
      if (await save({ ...draft, assetIds: chosen })) {
        setStatus(draft.visible ? 'Đã lưu trưng bày cho đồng nghiệp.' : 'Đã lưu ở chế độ riêng tư.');
        await refresh().catch(() => {});
      } else setStatus('Chưa lưu được. Hãy kiểm tra các mục đã chọn.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5"
      aria-label="Trưng bày bộ sưu tập"
    >
      <h3 className="font-semibold text-slate-900">Trưng bày bộ sưu tập</h3>
      {canEdit && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-slate-700">Chỉnh trưng bày của tôi</summary>
          <form className="mt-2 space-y-2.5 text-sm" onSubmit={(event) => void store(event)}>
            <label className="flex items-center gap-2 text-slate-800">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={draft.visible}
                onChange={(event) => setDraft({ ...draft, visible: event.target.checked })}
              />{' '}
              Hiện những mục đã chọn với đồng nghiệp
            </label>
            <p className="text-xs text-slate-600">
              Đã chọn {chosen.length}/{SHOWCASE_MAX_ASSETS}. Chỉ các món còn trong kho mới hiện.
            </p>
            <div className="grid max-h-48 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {choices.map((asset) => {
                const checked = chosen.includes(asset.assetId);
                return (
                  <label
                    key={asset.assetId}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-800"
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={checked}
                      disabled={busy || (!checked && chosen.length >= SHOWCASE_MAX_ASSETS)}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          assetIds: event.target.checked
                            ? [...chosen, asset.assetId]
                            : chosen.filter((id) => id !== asset.assetId),
                        })
                      }
                    />
                    <span>
                      {findItem(asset.itemId)?.nameVi} · {asset.assetId.slice(-8)}
                      {asset.enhancement > 0 ? ` +${asset.enhancement}` : ''}
                    </span>
                  </label>
                );
              })}
            </div>
            <label className="block text-xs font-semibold text-slate-700">
              Huy hiệu{' '}
              <select
                className={`mt-1 block min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-normal text-slate-900 ${FOCUS_RING}`}
                value={draft.badgeId ?? ''}
                onChange={(event) =>
                  setDraft({ ...draft, badgeId: (event.target.value || null) as AchievementId | null })
                }
              >
                <option value="">Không trưng bày huy hiệu</option>
                {badgeIds.map((id) => (
                  <option key={id} value={id}>
                    {badgeLabel(id)}
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className={primaryControl} disabled={busy}>
              Lưu trưng bày
            </button>
          </form>
        </details>
      )}
      <p aria-live="polite" className="text-xs text-slate-700">
        {status}
      </p>
      {canEdit && (
        <button
          type="button"
          className={control}
          disabled={busy}
          onClick={() => void refresh().catch(() => setStatus('Chưa tải lại được.'))}
        >
          Làm mới trưng bày
        </button>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {publicCards.map((card) => (
          <article
            key={card.playerId}
            className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-sm"
          >
            <h4 className="font-semibold text-slate-900">
              {card.playerId === actorId
                ? 'Trưng bày của tôi'
                : (card.displayName ?? `Đồng nghiệp · ${card.playerId.slice(-6)}`)}
            </h4>
            {card.badgeId && <p className="text-xs text-slate-700">Huy hiệu: {badgeLabel(card.badgeId)}</p>}
            <ul className="space-y-0.5">
              {card.items.map((item, index) => {
                const definition = findItem(item.itemId);
                return (
                  <li key={index} className="flex items-center gap-1 text-xs text-slate-800">
                    {definition?.nameVi ?? item.itemId}
                    {item.enhancement > 0 ? ` +${item.enhancement}` : ''}
                    {definition && <ItemRankBadge rank={definition.rank} />}
                  </li>
                );
              })}
            </ul>
          </article>
        ))}
      </div>
      {canEdit && !publicCards.length && <p className="text-xs text-slate-600">Chưa có trưng bày được chia sẻ.</p>}
    </section>
  );
}
