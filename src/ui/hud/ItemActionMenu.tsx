import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Footprints, Heart, Moon, PawPrint, Sparkles, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { itemBehaviorLabel } from '../../kernel/types/itemBehavior';
import type { PetCommandAction, PetIntent } from '../../world/engine/petBehavior';
import { getPlacedItemTargets } from '../../world/engine/interaction/placedItemTargets';
import {
  createLiveInteractionSnapshot,
  executeLocalPetAction,
  getLocalPetTargetInfo,
  handleWorldTargetClick,
  interactionCoordinator,
  useSelectedWorldItem,
} from '../../world/engine/interaction/officeInteractionRuntime';
import { evaluateInteractionTarget } from '../../world/engine/interaction/interactionResolver';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import { useWorldStore } from '../../world/store/useWorldStore';
import { FOCUS_RING, getHudTheme } from './hudTheme';

const subscribe = (listener: () => void) => interactionCoordinator.subscribe(listener);

const PET_INTENT_LABEL_VI: Record<PetIntent, string> = {
  follow: 'Đang theo chủ',
  'catch-up': 'Đang chạy theo',
  idle: 'Đang quan sát',
  rest: 'Đang nghỉ ngơi',
  sleep: 'Đang ngủ say',
  wake: 'Vừa tỉnh dậy',
  explore: 'Đang khám phá',
  play: 'Đang chơi vui',
  greet: 'Đang vẫy đuôi chào',
  interact: 'Đang rất vui vẻ',
  recover: 'Đang tìm đường',
};

const PET_ACTIONS: ReadonlyArray<{
  action: PetCommandAction;
  labelVi: string;
  feedbackVi: string;
  icon: typeof Heart;
}> = [
  { action: 'pet', labelVi: 'Vuốt ve', feedbackVi: 'Thích thú khi được vuốt ve!', icon: Heart },
  { action: 'play', labelVi: 'Chơi cùng', feedbackVi: 'Đang nô đùa hào hứng!', icon: Sparkles },
  { action: 'follow', labelVi: 'Theo chủ', feedbackVi: 'Sẵn sàng đi theo bạn!', icon: Footprints },
  { action: 'rest', labelVi: 'Nghỉ ngơi', feedbackVi: 'Đang nằm nghỉ thư giãn.', icon: Moon },
];

export function ItemActionMenu() {
  const selectedId = useSelectedWorldItem((state) => state.id);
  const equippedPet = useWorldProjection((state) => state.equippedPet);
  const target = useWorldProjection(
    useShallow((state) =>
      selectedId && !selectedId.startsWith('pet:')
        ? getPlacedItemTargets(state).find(({ id }) => id === selectedId)
        : undefined,
    ),
  );
  const panel = useRef<HTMLDivElement>(null);
  const theme = getHudTheme(useWorldStore((state) => state.lightingMode));
  const [petFeedback, setPetFeedback] = useState<string | null>(null);
  const status = useSyncExternalStore(subscribe, () => {
    if (interactionCoordinator.isPending(selectedId ?? undefined)) return 'Đang xử lý…';
    const state = interactionCoordinator.getState();
    return state.pendingTargetId === selectedId && state.phase === 'approaching' ? 'Đang đến gần…' : '';
  });

  const close = () => {
    setPetFeedback(null);
    useSelectedWorldItem.setState({ id: null });
  };

  useEffect(() => {
    setPetFeedback(null);
    if (selectedId) {
      (
        panel.current?.querySelector<HTMLButtonElement>('[data-item-behavior]:not(:disabled)') ??
        panel.current?.querySelector('button')
      )?.focus();
    }
  }, [selectedId]);

  if (!selectedId) return null;

  // Contextual Pet Companion Action Panel (shares unified OverlayManager popover:itemAction slot)
  if (selectedId.startsWith('pet:')) {
    const petId = selectedId.slice(4);
    const petInfo = getLocalPetTargetInfo(petId);
    const petName =
      equippedPet?.petId === petId ? equippedPet.nickname || petInfo?.nameVi || 'Thú cưng' : petInfo?.nameVi;
    const intentLabel = petInfo ? PET_INTENT_LABEL_VI[petInfo.intent] : 'Không ở gần';
    return (
      <div
        ref={panel}
        role="group"
        aria-label={`Tương tác với ${petName ?? 'thú cưng'}`}
        data-overlay-id="popover:itemAction"
        data-testid="pet-action-menu"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            close();
          }
        }}
        className={`pointer-events-auto w-[264px] rounded-2xl border p-2.5 text-xs shadow-xl ${theme.panelStrong}`}
      >
        <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#DF7138] text-white">
              <PawPrint className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 leading-tight">
              <strong className={`block truncate text-xs font-bold ${theme.textPrimary}`}>
                {petName ?? 'Thú cưng'}
              </strong>
              <span className={`block text-[10px] font-medium ${theme.textMuted}`}>{intentLabel}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Đóng bảng tương tác thú cưng"
            className={`rounded-md p-1 opacity-75 transition-opacity hover:opacity-100 ${FOCUS_RING}`}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {PET_ACTIONS.map(({ action, labelVi, feedbackVi, icon: Icon }) => (
            <button
              key={action}
              type="button"
              data-item-behavior
              data-testid={`pet-action-${action}`}
              disabled={!petInfo}
              onClick={() => {
                const res = executeLocalPetAction(petId, action);
                setPetFeedback(res.ok ? feedbackVi : (res.reasonVi ?? 'Không thể tương tác lúc này.'));
              }}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors disabled:opacity-45 ${FOCUS_RING} ${
                theme.isDark ? 'border-slate-600/80' : 'border-[#dfd5c5]'
              } ${theme.buttonIdle}`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0 text-[#DF7138]" aria-hidden="true" />
              <span>{labelVi}</span>
            </button>
          ))}
        </div>

        {petFeedback && (
          <p role="status" className={`mt-2 px-1 text-[11px] font-medium ${theme.textSecondary}`}>
            {petFeedback}
          </p>
        )}
      </div>
    );
  }

  const item = target?.metadata?.placedItem;
  const snapshot = target && createLiveInteractionSnapshot();
  return (
    <div
      ref={panel}
      role="group"
      aria-label={target?.labelVi ?? 'Vật phẩm'}
      data-overlay-id="popover:itemAction"
      data-testid="item-action-menu"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
      className={`pointer-events-auto w-56 rounded-xl border p-2 text-xs shadow-lg ${theme.panelStrong}`}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-1">
        <strong>{target?.labelVi ?? 'Vật phẩm không còn khả dụng'}</strong>
        <button
          type="button"
          onClick={close}
          aria-label="Đóng thao tác vật phẩm"
          className="rounded p-0.5 opacity-75 transition-opacity hover:opacity-100"
        >
          <X size={16} />
        </button>
      </div>
      {target &&
        item &&
        snapshot &&
        item.behaviors.map((behavior) => {
          const resolution = evaluateInteractionTarget(target, snapshot, behavior.id);
          const label = itemBehaviorLabel(behavior, item.instance.behaviors[behavior.id]);
          const schema = behavior.input;
          const choices =
            schema?.kind === 'choice' ? schema.values : schema?.kind === 'boolean' ? [true, false] : [undefined];
          const disabled = !resolution?.available || Boolean(status);
          if (schema?.kind === 'integer') {
            return (
              <form
                key={behavior.id}
                className="flex items-center gap-1 pb-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  const input = Number(new FormData(event.currentTarget).get('value'));
                  handleWorldTargetClick(selectedId, { behaviorId: behavior.id, input });
                }}
              >
                <input
                  type="number"
                  name="value"
                  aria-label={behavior.label}
                  required
                  min={schema.min}
                  max={schema.max}
                  step={1}
                  defaultValue={schema.min}
                  disabled={disabled}
                  className={`min-h-9 w-16 rounded-md px-1 ${theme.input}`}
                />
                <button
                  type="submit"
                  data-item-behavior
                  disabled={disabled}
                  title={resolution?.unavailableReasonVi}
                  className={`min-h-9 rounded-lg px-2 text-left disabled:opacity-50 ${theme.buttonIdle}`}
                >
                  {label}
                </button>
              </form>
            );
          }
          return (
            <div key={behavior.id}>
              {choices.map((choice) => (
                <button
                  type="button"
                  key={String(choice ?? behavior.id)}
                  data-item-behavior
                  disabled={disabled}
                  title={resolution?.unavailableReasonVi}
                  onClick={() => handleWorldTargetClick(selectedId, { behaviorId: behavior.id, input: choice })}
                  className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left disabled:opacity-50 ${theme.buttonIdle}`}
                >
                  <span aria-hidden>{behavior.icon}</span>
                  <span>
                    {choice === undefined
                      ? label
                      : `${label} · ${typeof choice === 'boolean' ? (choice ? 'Bật' : 'Tắt') : choice}`}
                  </span>
                </button>
              ))}
              {resolution?.unavailableReasonVi && <p className="px-2 opacity-70">{resolution.unavailableReasonVi}</p>}
            </div>
          );
        })}
      {status && (
        <p role="status" className="px-2 pt-1">
          {status}
        </p>
      )}
    </div>
  );
}
