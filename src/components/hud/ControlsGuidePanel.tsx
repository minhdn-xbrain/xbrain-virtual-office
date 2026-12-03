import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useGameStore } from '../../store/useGameStore';
import { FOCUS_RING, getHudTheme } from './hudTheme';

function shouldCollapseByDefault(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 1360 || window.innerHeight <= 760;
}

/**
 * Bottom-right collapsible Vietnamese keyboard controls guide.
 * Auto-collapses on compact laptop viewports (e.g. 1280×720) to keep >=75% canvas unobstructed.
 */
export function ControlsGuidePanel() {
  const lightingMode = useGameStore((s) => s.lightingMode);
  const [guideCollapsed, setGuideCollapsed] = useState<boolean>(shouldCollapseByDefault);
  const theme = getHudTheme(lightingMode);

  return (
    <aside
      aria-label="Hướng dẫn phím điều khiển"
      className={`pointer-events-auto hidden rounded-xl border sm:block ${theme.panel}`}
    >
      <button
        type="button"
        data-testid="controls-guide-toggle"
        onClick={(e) => {
          setGuideCollapsed((c) => !c);
          e.currentTarget.blur();
        }}
        aria-expanded={!guideCollapsed}
        className={`flex min-h-[36px] w-full items-center justify-between gap-4 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${FOCUS_RING} ${theme.textPrimary}`}
      >
        <span>Điều khiển</span>
        {guideCollapsed ? (
          <ChevronUp className={`h-3.5 w-3.5 ${theme.iconMuted}`} />
        ) : (
          <ChevronDown className={`h-3.5 w-3.5 ${theme.iconMuted}`} />
        )}
      </button>

      {!guideCollapsed && (
        <dl
          className={`grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 border-t px-3.5 py-2.5 text-xs ${theme.borderDivider}`}
        >
          <dt className={`font-mono-num rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${theme.kbd}`}>
            W A S D
          </dt>
          <dd className={`whitespace-nowrap ${theme.textSecondary}`}>
            Di chuyển theo hướng camera
          </dd>

          <dt className={`font-mono-num rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${theme.kbd}`}>
            E
          </dt>
          <dd className={`whitespace-nowrap ${theme.textSecondary}`}>
            Tương tác / Ngồi / Vật phẩm
          </dd>

          <dt className={`font-mono-num rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${theme.kbd}`}>
            V
          </dt>
          <dd className={`whitespace-nowrap ${theme.textSecondary}`}>Đổi góc nhìn</dd>

          <dt className={`font-mono-num rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${theme.kbd}`}>
            Q / R · Chuột phải
          </dt>
          <dd className={`whitespace-nowrap ${theme.textSecondary}`}>Xoay camera</dd>

          <dt className={`font-mono-num rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${theme.kbd}`}>
            Nhấn vào đồng nghiệp
          </dt>
          <dd className={`whitespace-nowrap ${theme.textSecondary}`}>Vẫy tay / Đi tới gần</dd>

          <dt className={`font-mono-num rounded px-1.5 py-0.5 text-center text-[11px] font-semibold ${theme.kbd}`}>
            Enter / Esc
          </dt>
          <dd className={`whitespace-nowrap ${theme.textSecondary}`}>Mở / Đóng chat &amp; hộp thoại</dd>
        </dl>
      )}
    </aside>
  );
}
