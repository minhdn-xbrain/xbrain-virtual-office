import type { ReactNode } from 'react';
import { FOCUS_RING } from '../hud/hudTheme';

export function OfficeConfirmation({
  label,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  busy = false,
  confirmDisabled = false,
  testId,
  confirmTestId,
}: {
  label: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  confirmDisabled?: boolean;
  testId?: string;
  confirmTestId?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-testid={testId}
      className="space-y-3 rounded-lg border border-rose-200 bg-rose-50 p-3"
    >
      <p className="text-sm text-rose-950">{children}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={onCancel}
          className={`min-h-9 rounded-lg border border-office-border bg-white px-3 text-xs font-semibold ${FOCUS_RING}`}
        >
          Hủy
        </button>
        <button
          type="button"
          disabled={busy || confirmDisabled}
          data-testid={confirmTestId}
          onClick={onConfirm}
          className={`min-h-9 rounded-lg bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 ${FOCUS_RING}`}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
