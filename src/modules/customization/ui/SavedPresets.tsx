import { useId, useState, type ReactNode } from 'react';
import { MAX_CUSTOMIZATION_NAME, MAX_CUSTOMIZATION_PRESETS, type DeskPresetRequest } from '../../../kernel/types/customization';
import { FOCUS_RING } from '../../../ui/hud/hudTheme';

const buttonClass = `min-h-9 rounded-lg border border-slate-300 px-3 text-xs font-semibold disabled:opacity-50 ${FOCUS_RING}`;

export function SavedPresets<T extends { id: string; name: string }>({
  title, entries, canSave, canApply, update, preview,
}: {
  title: string;
  entries: readonly T[];
  canSave: boolean;
  canApply: boolean;
  update: (request: DeskPresetRequest) => Promise<boolean>;
  preview?: (entry: T) => ReactNode;
}) {
  const labelId = useId();
  const [name, setName] = useState('');
  const [renamingId, setRenamingId] = useState<string>();
  const [rename, setRename] = useState('');
  const [busy, setBusy] = useState(false);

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

  return <section aria-labelledby={labelId} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5 text-slate-800">
    <h3 id={labelId} className="text-sm font-bold">{title}</h3>
    <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void submit({ action: 'save', name }); }}>
      <input aria-label="Tên cấu hình mới" maxLength={MAX_CUSTOMIZATION_NAME} value={name} onChange={(event) => setName(event.target.value)}
        disabled={!canSave || busy} className={`min-h-9 rounded-lg border border-slate-300 px-2 text-sm ${FOCUS_RING}`} />
      <button type="submit" disabled={!canSave || !name.trim() || busy || entries.length >= MAX_CUSTOMIZATION_PRESETS} className={buttonClass}>
        Lưu cấu hình hiện tại
      </button>
    </form>
    {entries.length >= MAX_CUSTOMIZATION_PRESETS && <p className="text-xs">Đã lưu tối đa {MAX_CUSTOMIZATION_PRESETS} cấu hình.</p>}
    <ul className="space-y-1">
      {entries.map((entry) => <li key={entry.id} className="space-y-2 rounded-lg bg-slate-50 p-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="grow break-all text-sm font-medium">{entry.name}</span>
          <button type="button" disabled={!canApply || busy} onClick={() => void submit({ action: 'apply', id: entry.id })} className={buttonClass}>Áp dụng</button>
          <button type="button" onClick={() => { setRenamingId(entry.id); setRename(entry.name); }} disabled={busy} className={buttonClass}>Đổi tên</button>
          <button type="button" disabled={busy} onClick={() => void submit({ action: 'delete', id: entry.id })} className={buttonClass}>Xóa</button>
        </div>
        {renamingId === entry.id && <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault(); void submit({ action: 'rename', id: entry.id, name: rename });
        }}>
          <input aria-label={`Đổi tên ${entry.name}`} value={rename} maxLength={MAX_CUSTOMIZATION_NAME}
            onChange={(event) => setRename(event.target.value)} className={`min-h-9 rounded-lg border border-slate-300 px-2 text-sm ${FOCUS_RING}`} />
          <button type="submit" disabled={busy || !rename.trim()} className={buttonClass}>Lưu tên</button>
          <button type="button" onClick={() => setRenamingId(undefined)} className={buttonClass}>Hủy</button>
        </form>}
        {preview && <details className="text-xs"><summary className={`cursor-pointer ${FOCUS_RING}`}>Xem trước</summary>{preview(entry)}</details>}
      </li>)}
    </ul>
  </section>;
}
