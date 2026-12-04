import { useEffect, useState, type FormEvent } from 'react';
import type { AchievementId } from '../../../kernel/types/activity';
import type { InventoryAsset, ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { SHOWCASE_MAX_ASSETS, type ShowcasePreference } from '../../../kernel/types/showcase';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import { useCommerceStore } from '../store/useCommerceStore';

const defaults: ShowcasePreference = { visible: false, assetIds: [], badgeId: null };
const control = `rounded border px-2 py-1 text-xs disabled:opacity-50 ${FOCUS_RING}`;

export function CollectionShowcase({ actorId, canEdit, assets, badgeIds, badgeLabel, findItem, refresh }: {
  actorId?: string; canEdit: boolean; assets: readonly InventoryAsset[]; badgeIds: readonly AchievementId[];
  badgeLabel: (id: AchievementId) => string; findItem: (id: string) => ItemDefinition | undefined; refresh: () => Promise<void>;
}) {
  const stored = useCommerceStore((state) => state.showcase);
  const save = useCommerceStore((state) => state.saveShowcase);
  const publicCards = useCommerceStore((state) => state.publicShowcases);
  const [draft, setDraft] = useState(stored ?? defaults);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  useEffect(() => { setDraft(stored ?? defaults); }, [stored]);
  useEffect(() => { void refresh().catch(() => setStatus('Chưa tải được trưng bày của đồng nghiệp.')); }, [refresh]);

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
    } finally { setBusy(false); }
  };
  return <section className="space-y-2 rounded-xl border p-3" aria-label="Trưng bày bộ sưu tập">
    <h3 className="font-semibold">Trưng bày bộ sưu tập</h3>
    {canEdit && <details>
      <summary className="cursor-pointer text-sm">Chỉnh trưng bày của tôi</summary>
      <form className="space-y-2 text-sm" onSubmit={(event) => void store(event)}>
        <label className="block"><input type="checkbox" checked={draft.visible}
          onChange={(event) => setDraft({ ...draft, visible: event.target.checked })} /> Hiện những mục đã chọn với đồng nghiệp</label>
        <p className="text-xs">Đã chọn {chosen.length}/{SHOWCASE_MAX_ASSETS}. Chỉ các món còn trong kho mới hiện.</p>
        <div className="grid max-h-48 gap-1 overflow-y-auto sm:grid-cols-2">
          {choices.map((asset) => {
            const checked = chosen.includes(asset.assetId);
            return <label key={asset.assetId} className="block rounded border p-1 text-xs">
              <input type="checkbox" checked={checked} disabled={busy || (!checked && chosen.length >= SHOWCASE_MAX_ASSETS)}
                onChange={(event) => setDraft({ ...draft, assetIds: event.target.checked ? [...chosen, asset.assetId] : chosen.filter((id) => id !== asset.assetId) })} />
              {' '}{findItem(asset.itemId)?.nameVi} · {asset.assetId.slice(-8)}{asset.enhancement > 0 ? ` +${asset.enhancement}` : ''}
            </label>;
          })}
        </div>
        <label className="block">Huy hiệu <select value={draft.badgeId ?? ''} onChange={(event) =>
          setDraft({ ...draft, badgeId: (event.target.value || null) as AchievementId | null })}>
          <option value="">Không trưng bày huy hiệu</option>{badgeIds.map((id) => <option key={id} value={id}>{badgeLabel(id)}</option>)}
        </select></label>
        <button type="submit" className={control} disabled={busy}>Lưu trưng bày</button>
      </form>
    </details>}
    <p aria-live="polite" className="text-xs">{status}</p>
    {canEdit && <button type="button" className={control} disabled={busy} onClick={() => void refresh().catch(() => setStatus('Chưa tải lại được.'))}>Làm mới trưng bày</button>}
    <div className="grid gap-2 sm:grid-cols-2">
      {publicCards.map((card) => <article key={card.playerId} className="space-y-1 rounded border p-2 text-sm">
        <h4 className="font-semibold">{card.playerId === actorId ? 'Trưng bày của tôi' : card.displayName ?? `Đồng nghiệp · ${card.playerId.slice(-6)}`}</h4>
        {card.badgeId && <p>Huy hiệu: {badgeLabel(card.badgeId)}</p>}
        <ul>{card.items.map((item, index) => {
          const definition = findItem(item.itemId);
          return <li key={index} className="flex items-center gap-1 text-xs">
            {definition?.nameVi ?? item.itemId}{item.enhancement > 0 ? ` +${item.enhancement}` : ''}
            {definition && <ItemRankBadge rank={definition.rank} />}
          </li>;
        })}</ul>
      </article>)}
    </div>
    {canEdit && !publicCards.length && <p className="text-xs">Chưa có trưng bày được chia sẻ.</p>}
  </section>;
}
