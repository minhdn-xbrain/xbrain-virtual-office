import { useMemo, useState, type FormEvent } from 'react';
import { ITEM_RANKS, type ItemRank } from '../../../kernel/types/itemRank';
import type { CatalogPublishRequest } from '../../../kernel/types/catalogManagement';
import type { ItemDefinition } from '../../../kernel/types/inventoryAsset';
import { ItemRankBadge } from '../../../ui/hud/ItemRankBadge';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';
import {
  catalogTemplateCategories,
  officeCatalog,
  getItemDefinition,
  CATALOG_CATEGORY_LABELS_VI,
} from '../domain/itemCatalog';
import { useInventoryStore } from '../store/useInventoryStore';
import { ItemVoxelBadge } from './ItemVoxelBadge';

const field = `mt-1 min-h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 ${FOCUS_RING}`;
const button = `min-h-9 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`;
const primaryButton = `min-h-9 rounded-lg bg-[#223042] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#192433] disabled:opacity-50 ${FOCUS_RING}`;
const templates = officeCatalog();

function fromTemplate(item: ItemDefinition, templateId: string, create: boolean): CatalogPublishRequest {
  return {
    itemId: create ? '' : item.id,
    templateId,
    expectedVersion: create ? 0 : item.definitionVersion,
    nameVi: item.nameVi,
    descriptionVi: item.descriptionVi,
    nameEn: item.nameEn,
    descriptionEn: item.descriptionEn,
    edition: item.edition,
    category: item.category,
    rank: item.rank,
    price: item.price,
    ...item.palette,
    shop: item.capabilities.shop,
    retired: item.lifecycle === 'retired',
    collectionIds: item.collectionIds ?? [],
    allowEnhance: item.capabilities.enhance,
    allowRecycle: item.capabilities.recycle,
    allowGift: item.capabilities.gift,
    allowTrade: item.capabilities.trade,
    allowDrop: item.capabilities.drop,
  };
}

export function CatalogManagerPanel({ collections }: { collections: readonly { id: string; nameVi: string }[] }) {
  const revisions = useInventoryStore((state) => state.catalogRevisions);
  const drafts = useInventoryStore((state) => state.catalogDrafts);
  const saveDraft = useInventoryStore((state) => state.saveCatalogDraft);
  const publish = useInventoryStore((state) => state.publishCatalogItem);
  const catalog = useMemo(() => officeCatalog(revisions), [revisions]);
  const [draft, setDraft] = useState<CatalogPublishRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const open = (id: string) => {
    setResult('');
    const item = catalog.find((entry) => entry.id === id);
    setDraft(
      item
        ? fromTemplate(
            item,
            revisions
              .slice()
              .reverse()
              .find((entry) => entry.itemId === id)?.templateId ?? id,
            false,
          )
        : null,
    );
  };
  const update = (patch: Partial<CatalogPublishRequest>) =>
    setDraft((current) => (current ? { ...current, ...patch } : current));
  const base = draft ? getItemDefinition(draft.templateId) : undefined;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    try {
      if (!(await publish(draft))) {
        setResult('Không lưu được. Kiểm tra thông báo và tải lại nếu phiên bản đã đổi.');
        return;
      }
      setResult(`Đã lưu ${draft.nameVi}, phiên bản ${draft.expectedVersion + 1}.`);
      setDraft(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-sm"
      aria-label="Quản lý danh mục"
    >
      <h3 className="font-semibold text-slate-900">Quản lý danh mục</h3>
      <label className="block text-xs font-semibold text-slate-700">
        Chọn định nghĩa
        <select
          className={field}
          disabled={busy}
          value={draft?.expectedVersion ? draft.itemId : ''}
          onChange={(event) => open(event.target.value)}
        >
          <option value="">Chọn vật phẩm hiện có</option>
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.nameVi} · v{item.definitionVersion}
              {item.lifecycle === 'retired' ? ' · đã ngừng bán' : ''}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className={button}
        disabled={busy}
        onClick={() => {
          setResult('');
          setDraft(fromTemplate(templates[0], templates[0].id, true));
        }}
      >
        Tạo vật phẩm từ mẫu
      </button>
      {drafts.length > 0 && (
        <label className="block text-xs font-semibold text-slate-700">
          Bản nháp riêng của tôi
          <select
            className={field}
            value=""
            disabled={busy}
            onChange={(event) => {
              const selected = drafts.find((entry) => entry.itemId === event.target.value);
              if (selected) {
                setResult('Đang mở bản nháp riêng.');
                setDraft(selected);
              }
            }}
          >
            <option value="">Mở bản nháp đã lưu</option>
            {drafts.map((entry) => (
              <option key={entry.itemId} value={entry.itemId}>
                {entry.nameVi}
              </option>
            ))}
          </select>
        </label>
      )}
      <p aria-live="polite" className="text-xs text-slate-700">
        {result}
      </p>
      {draft && base && (
        <form className="space-y-2" onSubmit={(event) => void save(event)}>
          {draft.expectedVersion === 0 && (
            <>
              <label>
                Mẫu
                <select
                  className={field}
                  value={draft.templateId}
                  onChange={(event) => {
                    const item = templates.find((candidate) => candidate.id === event.target.value);
                    if (item) setDraft({ ...fromTemplate(item, item.id, true), itemId: draft.itemId });
                  }}
                >
                  {templates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.nameVi}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Mã vật phẩm
                <input
                  className={field}
                  required
                  pattern="[a-z0-9][a-z0-9-]{0,79}"
                  value={draft.itemId}
                  onChange={(event) => update({ itemId: event.target.value })}
                />
              </label>
            </>
          )}
          <p>
            {CATALOG_CATEGORY_LABELS_VI[base.category]} · {base.ownershipKind} · phiên bản mới{' '}
            {draft.expectedVersion + 1}
          </p>
          <label>
            Danh mục
            <select
              className={field}
              value={draft.category ?? base.category}
              onChange={(event) => update({ category: event.target.value as CatalogPublishRequest['category'] })}
            >
              {catalogTemplateCategories(base).map((id) => (
                <option key={id} value={id}>
                  {CATALOG_CATEGORY_LABELS_VI[id]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tên tiếng Việt
            <input
              className={field}
              required
              maxLength={80}
              value={draft.nameVi}
              onChange={(event) => update({ nameVi: event.target.value })}
            />
          </label>
          <label>
            Mô tả
            <textarea
              className={field}
              required
              maxLength={500}
              value={draft.descriptionVi}
              onChange={(event) => update({ descriptionVi: event.target.value })}
            />
          </label>
          <label>
            Tên tiếng Anh
            <input
              className={field}
              maxLength={80}
              value={draft.nameEn ?? ''}
              onChange={(event) => update({ nameEn: event.target.value || undefined })}
            />
          </label>
          <label>
            Mô tả tiếng Anh
            <textarea
              className={field}
              maxLength={500}
              value={draft.descriptionEn ?? ''}
              onChange={(event) => update({ descriptionEn: event.target.value || undefined })}
            />
          </label>
          <label>
            Phiên bản sưu tầm
            <input
              className={field}
              maxLength={40}
              value={draft.edition ?? ''}
              onChange={(event) => update({ edition: event.target.value || undefined })}
            />
          </label>
          <label>
            Hạng
            <select
              className={field}
              value={draft.rank}
              onChange={(event) => update({ rank: event.target.value as ItemRank })}
            >
              {ITEM_RANKS.map((rank) => (
                <option key={rank}>{rank}</option>
              ))}
            </select>
          </label>
          <label>
            Giá OC
            <input
              className={field}
              required
              type="number"
              min={0}
              max={100000}
              value={draft.price}
              onChange={(event) => update({ price: Number(event.target.value) })}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['primary', 'Màu chính'],
                ['secondary', 'Màu phụ'],
                ['accent', 'Màu nhấn'],
              ] as const
            ).map(([key, label]) => (
              <label className="text-xs" key={key}>
                {label}
                <input
                  type="color"
                  className="block"
                  value={draft[key]}
                  onChange={(event) => update({ [key]: event.target.value })}
                />
              </label>
            ))}
          </div>
          <label className="block">
            <input
              type="checkbox"
              checked={draft.shop}
              disabled={!base.capabilities.shop}
              onChange={(event) => update({ shop: event.target.checked })}
            />{' '}
            Bán trong cửa hàng
          </label>
          {base.capabilities.enhance && (
            <label className="block">
              <input
                type="checkbox"
                checked={draft.allowEnhance ?? true}
                onChange={(event) => update({ allowEnhance: event.target.checked })}
              />{' '}
              Cho phép nâng cấp
            </label>
          )}
          {base.capabilities.recycle && (
            <label className="block">
              <input
                type="checkbox"
                checked={draft.allowRecycle ?? true}
                onChange={(event) => update({ allowRecycle: event.target.checked })}
              />{' '}
              Cho phép tái chế
            </label>
          )}
          {(
            [
              ['allowGift', 'gift', 'Cho phép tặng'],
              ['allowTrade', 'trade', 'Cho phép trao đổi'],
              ['allowDrop', 'drop', 'Cho phép thả trong văn phòng'],
            ] as const
          ).map(
            ([key, capability, label]) =>
              base.capabilities[capability] && (
                <label className="block" key={key}>
                  <input
                    type="checkbox"
                    checked={draft[key] ?? true}
                    onChange={(event) => update({ [key]: event.target.checked })}
                  />{' '}
                  {label}
                </label>
              ),
          )}
          <fieldset className="grid grid-cols-2 gap-1 text-xs">
            <legend>Bộ sưu tập tùy chọn (không đổi điều kiện nhận thưởng)</legend>
            {collections.map((entry) => {
              const ids = draft.collectionIds ?? [];
              const chosen = ids.includes(entry.id);
              return (
                <label key={entry.id}>
                  <input
                    type="checkbox"
                    checked={chosen}
                    disabled={!chosen && ids.length >= 8}
                    onChange={(event) =>
                      update({
                        collectionIds: event.target.checked ? [...ids, entry.id] : ids.filter((id) => id !== entry.id),
                      })
                    }
                  />{' '}
                  {entry.nameVi}
                </label>
              );
            })}
          </fieldset>
          <label className="block">
            <input
              type="checkbox"
              checked={draft.retired}
              disabled={!draft.expectedVersion}
              onChange={(event) => update({ retired: event.target.checked })}
            />{' '}
            Ngừng bán (không xóa tài sản đã sở hữu)
          </label>
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <ItemVoxelBadge
              item={{ ...base, palette: { primary: draft.primary, secondary: draft.secondary, accent: draft.accent } }}
            />
            <span>
              {draft.nameVi} · {draft.price} OC
            </span>
            <ItemRankBadge rank={draft.rank} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className={button}
              type="button"
              disabled={busy || !draft.itemId}
              onClick={() => {
                setBusy(true);
                void saveDraft({ itemId: draft.itemId, definition: draft })
                  .then((ok) => setResult(ok ? 'Đã lưu bản nháp riêng, chưa công bố.' : 'Chưa lưu được bản nháp.'))
                  .finally(() => setBusy(false));
              }}
            >
              Lưu nháp
            </button>
            {drafts.some((entry) => entry.itemId === draft.itemId) && (
              <button
                className={button}
                type="button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void saveDraft({ itemId: draft.itemId, definition: null })
                    .then((ok) => {
                      if (ok) {
                        setDraft(null);
                        setResult('Đã bỏ bản nháp.');
                      }
                    })
                    .finally(() => setBusy(false));
                }}
              >
                Bỏ bản nháp
              </button>
            )}
            <button className={primaryButton} type="submit" disabled={busy}>
              Công bố phiên bản
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
