import { useEffect, useRef, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { itemBehaviorLabel } from '../../kernel/types/itemBehavior';
import { getPlacedItemTargets } from '../../world/engine/interaction/placedItemTargets';
import {
  createLiveInteractionSnapshot,
  handleWorldTargetClick,
  interactionCoordinator,
  useSelectedWorldItem,
} from '../../world/engine/interaction/officeInteractionRuntime';
import { evaluateInteractionTarget } from '../../world/engine/interaction/interactionResolver';
import { useWorldProjection } from '../../world/store/useWorldProjection';
import { useWorldStore } from '../../world/store/useWorldStore';
import { getHudTheme } from './hudTheme';

const subscribe = (listener: () => void) => interactionCoordinator.subscribe(listener);

export function ItemActionMenu() {
  const selectedId = useSelectedWorldItem((state) => state.id);
  const target = useWorldProjection(
    useShallow((state) => (selectedId ? getPlacedItemTargets(state).find(({ id }) => id === selectedId) : undefined)),
  );
  const panel = useRef<HTMLDivElement>(null);
  const theme = getHudTheme(useWorldStore((state) => state.lightingMode));
  const status = useSyncExternalStore(subscribe, () => {
    if (interactionCoordinator.isPending(selectedId ?? undefined)) return 'Đang xử lý…';
    const state = interactionCoordinator.getState();
    return state.pendingTargetId === selectedId && state.phase === 'approaching' ? 'Đang đến gần…' : '';
  });

  const close = () => useSelectedWorldItem.setState({ id: null });
  useEffect(() => {
    if (selectedId)
      (
        panel.current?.querySelector<HTMLButtonElement>('[data-item-behavior]:not(:disabled)') ??
        panel.current?.querySelector('button')
      )?.focus();
  }, [selectedId]);

  const item = target?.metadata?.placedItem;
  if (!selectedId) return null;
  const snapshot = target && createLiveInteractionSnapshot();
  return (
    <div
      ref={panel}
      role="group"
      aria-label={target?.labelVi ?? 'Vật phẩm'}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
      }}
      className={`pointer-events-auto w-56 rounded-xl border p-2 text-xs shadow-lg ${theme.panel}`}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-1">
        <strong>{target?.labelVi ?? 'Vật phẩm không còn khả dụng'}</strong>
        <button type="button" onClick={close} aria-label="Đóng thao tác vật phẩm">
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
