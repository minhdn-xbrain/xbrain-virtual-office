import { useSyncExternalStore } from 'react';
import { interactionCoordinator } from '../../world/engine/interaction/officeInteractionRuntime';
import {
  Armchair,
  Coffee,
  Gamepad2,
  Laptop,
  LayoutGrid,
  Lightbulb,
  Megaphone,
  Presentation,
  Sparkles,
} from 'lucide-react';
import { useWorldStore } from '../../world/store/useWorldStore';
import type { InteractionActionType } from '../../world/types/worldTypes';
import { FOCUS_RING, getHudTheme } from './hudTheme';

const subscribeInteraction = (listener: () => void) => interactionCoordinator.subscribe(listener);

function ActionIcon({ type }: { type: InteractionActionType | null }) {
  switch (type) {
    case 'SitOnChair':
    case 'StandFromChair':
      return <Armchair className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" />;
    case 'UseCoffeeMachine':
    case 'PickUpCoffee':
    case 'PlaceCoffee':
      return <Coffee className="h-3.5 w-3.5 shrink-0 text-amber-400" />;
    case 'PickUpLaptop':
    case 'PlaceLaptop':
      return <Laptop className="h-3.5 w-3.5 shrink-0 text-sky-400" />;
    case 'InteractWithItem':
      return <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" />;
    case 'OpenAnnouncementBoard':
      return <Megaphone className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" />;
    case 'OpenMeetingProjector':
      return <Presentation className="h-3.5 w-3.5 shrink-0 text-sky-400" />;
    case 'OpenGomokuGame':
    case 'OpenArcadeStation':
      return <Gamepad2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
    case 'OpenDeskEditor':
      return <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" />;
    default:
      return <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" />;
  }
}

/**
 * Clickable Contextual Action Prompt positioned cleanly above the ephemeral hotbar label and Bottom Dock.
 * Shares the exact same unified interaction coordinator entry point as the `E` key.
 */
export function ContextActionPill() {
  const lightingMode = useWorldStore((s) => s.lightingMode);
  const activeInteraction = useWorldStore((s) => s.activeInteraction);
  const sittingChairId = useWorldStore((s) => s.sittingChairId);
  const nearbyChairId = useWorldStore((s) => s.nearbyChairId);
  const executeContextualInteraction = useWorldStore((s) => s.executeContextualInteraction);

  const targetId = activeInteraction?.targetId ?? sittingChairId ?? nearbyChairId ?? undefined;
  const pending = useSyncExternalStore(subscribeInteraction, () => interactionCoordinator.isPending(targetId));
  const theme = getHudTheme(lightingMode);

  const fallbackHint = sittingChairId ? 'Đứng dậy' : nearbyChairId ? 'Ngồi xuống' : null;

  const rawHint = activeInteraction?.hintVi ?? fallbackHint;
  const cleanLabel = rawHint ? rawHint.replace(/^Nhấn E để\s*/i, (m) => (m ? '' : m)) : null;
  const formattedLabel = cleanLabel ? cleanLabel.charAt(0).toUpperCase() + cleanLabel.slice(1) : null;

  if (!formattedLabel) return null;

  return (
    <button
      type="button"
      data-testid="contextual-interact-hint"
      data-announcement-trigger={
        activeInteraction?.type === 'OpenAnnouncementBoard' ? activeInteraction.targetId : undefined
      }
      disabled={pending}
      aria-busy={pending}
      aria-keyshortcuts="E"
      onClick={(e) => {
        executeContextualInteraction();
        e.currentTarget.blur();
      }}
      className={`pointer-events-auto flex min-h-[44px] max-w-[min(92vw,32rem)] items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg transition-colors sm:text-[13px] ${FOCUS_RING} ${
        theme.isDark
          ? 'border-[#DF7138]/75 bg-slate-900/95 hover:bg-slate-800'
          : 'border-[#223042] bg-[#223042]/95 hover:bg-[#192433]'
      }`}
    >
      <ActionIcon type={activeInteraction?.type ?? (sittingChairId ? 'StandFromChair' : 'SitOnChair')} />
      <span>{pending ? 'Đang xử lý…' : formattedLabel}</span>
      <kbd
        aria-hidden="true"
        className="font-mono-num rounded bg-office-action px-1.5 py-0.5 text-[11px] font-bold text-white"
      >
        E
      </kbd>
    </button>
  );
}
