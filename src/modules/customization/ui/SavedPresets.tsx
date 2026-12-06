import { useId, useState, type ReactNode } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import {
  MAX_CUSTOMIZATION_NAME,
  MAX_CUSTOMIZATION_PRESETS,
  type DeskPresetRequest,
} from '../../../kernel/types/customization';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

const secondaryButtonClass = `inline-flex min-h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`;
const iconButtonClass = `inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-transparent text-slate-500 transition-colors hover:border-slate-200 hover:bg-white hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`;

export function SavedPresets<T extends { id: string; name: string }>({
  title,
  entries,
  canSave,
  canApply,
  update,
  preview,
  placeholder = 'Nhập tên cấu hình...',
  saveLabel = 'Lưu cấu hình',
  emptyLabel = 'Chưa có cấu hình nào được lưu.',
  compact = false,
}: {
  title: string;
  entries: readonly T[];
  canSave: boolean;
  canApply: boolean;
  update: (request: DeskPresetRequest) => Promise<boolean>;
  preview?: (entry: T) => ReactNode;
  placeholder?: string;
  saveLabel?: string;
  emptyLabel?: string;
  compact?: boolean;
}) {
  const labelId = useId();
  const [name, setName] = useState('');
  const [renamingId, setRenamingId] = useState<string>();
  const [rename, setRename] = useState('');
  const [busy, setBusy] = useState(false);

  const isLimitReached = entries.length >= MAX_CUSTOMIZATION_PRESETS;
  const canSubmitNew = canSave && Boolean(name.trim()) && !busy && !isLimitReached;

  const submit = async (request: DeskPresetRequest) => {
    if (busy) return;
    setBusy(true);
    try {
      if (await update(request)) {
        if (request.action === 'save') setName('');
        if (request.action === 'rename' || request.action === 'delete') setRenamingId(undefined);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby={labelId}
      data-testid="saved-presets-section"
      className={`min-w-0 space-y-2.5 text-slate-800 ${
        compact ? 'border-t border-slate-200/90 pt-3' : 'rounded-xl border border-slate-200 bg-white p-3.5'
      }`}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h3 id={labelId} className="truncate text-xs font-bold text-slate-900" title={title}>
          {title}
        </h3>
        <span className="shrink-0 font-mono-num text-[11px] font-medium text-slate-500">
          {entries.length}/{MAX_CUSTOMIZATION_PRESETS}
        </span>
      </div>

      <form
        className={`min-w-0 ${compact ? 'space-y-1.5' : 'flex flex-wrap items-center gap-2'}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (!canSubmitNew) return;
          void submit({ action: 'save', name: name.trim() });
        }}
      >
        <input
          type="text"
          aria-label="Tên cấu hình mới"
          placeholder={placeholder}
          maxLength={MAX_CUSTOMIZATION_NAME}
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={!canSave || busy || isLimitReached}
          data-testid="saved-preset-input"
          className={`box-border min-h-9 min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#DF7138] disabled:bg-slate-50 disabled:text-slate-400 ${
            compact ? 'w-full' : 'flex-1'
          } ${FOCUS_RING}`}
        />
        <button
          type="submit"
          disabled={!canSubmitNew}
          data-testid="saved-preset-submit-btn"
          className={`inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${
            compact ? 'w-full' : ''
          } ${
            canSubmitNew
              ? 'bg-[#223042] text-white hover:bg-[#192433]'
              : 'cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400'
          } ${FOCUS_RING}`}
        >
          {saveLabel}
        </button>
      </form>

      {isLimitReached && (
        <p className="text-[11px] text-amber-800">
          Đã lưu tối đa {MAX_CUSTOMIZATION_PRESETS} cấu hình.
        </p>
      )}

      {entries.length === 0 ? (
        <p className="text-[11px] text-slate-500">{emptyLabel}</p>
      ) : (
        <ul
          data-testid="saved-presets-list"
          className="chat-scroll max-h-40 min-w-0 space-y-1.5 overflow-y-auto pr-0.5"
        >
          {entries.map((entry) => (
            <li
              key={entry.id}
              className="min-w-0 space-y-1.5 rounded-lg border border-slate-200/80 bg-slate-50/90 p-2"
            >
              <div className="flex min-w-0 items-center justify-between gap-1.5">
                <span
                  className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-800"
                  title={entry.name}
                >
                  {entry.name}
                </span>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    disabled={!canApply || busy}
                    onClick={() => void submit({ action: 'apply', id: entry.id })}
                    className={`inline-flex h-7 shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-700 transition-colors hover:border-[#223042] hover:bg-[#223042] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`}
                  >
                    Áp dụng
                  </button>
                  <button
                    type="button"
                    aria-label={`Đổi tên ${entry.name}`}
                    title="Đổi tên"
                    onClick={() => {
                      setRenamingId(entry.id);
                      setRename(entry.name);
                    }}
                    disabled={busy}
                    className={iconButtonClass}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa ${entry.name}`}
                    title="Xóa"
                    disabled={busy}
                    onClick={() => void submit({ action: 'delete', id: entry.id })}
                    className={`${iconButtonClass} hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {renamingId === entry.id && (
                <form
                  className="flex min-w-0 items-center gap-1"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!rename.trim()) return;
                    void submit({ action: 'rename', id: entry.id, name: rename.trim() });
                  }}
                >
                  <input
                    type="text"
                    aria-label={`Đổi tên ${entry.name}`}
                    value={rename}
                    maxLength={MAX_CUSTOMIZATION_NAME}
                    onChange={(event) => setRename(event.target.value)}
                    className={`box-border h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 ${FOCUS_RING}`}
                  />
                  <button
                    type="submit"
                    aria-label="Lưu tên mới"
                    title="Lưu tên"
                    disabled={busy || !rename.trim()}
                    className={secondaryButtonClass}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Hủy đổi tên"
                    title="Hủy"
                    onClick={() => setRenamingId(undefined)}
                    className={iconButtonClass}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </form>
              )}

              {preview && (
                <details className="min-w-0 text-[11px] text-slate-600">
                  <summary className={`cursor-pointer select-none font-medium text-slate-500 hover:text-slate-800 ${FOCUS_RING}`}>
                    Xem chi tiết
                  </summary>
                  <div className="min-w-0 break-words pt-1 text-slate-600">{preview(entry)}</div>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
