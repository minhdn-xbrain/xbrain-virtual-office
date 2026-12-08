import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

// Leave the canvas stacking context so pointer-transparent world nameplates (z=4/5)
// cannot paint over the card. Foreground HUD and dialogs (z>=10) stay above it.
export function OfficeGraphicsStatusLayer({ children }: { children: ReactNode }) {
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[8] flex items-start justify-center px-3 pt-28 text-center max-[359px]:pt-[9.25rem] md:items-center md:p-6">
      <div className="max-w-sm rounded-2xl border border-slate-300 bg-white p-2 shadow-lg max-[359px]:py-1 sm:p-3 md:p-6">
        {children}
      </div>
    </div>,
    document.body,
  );
}
