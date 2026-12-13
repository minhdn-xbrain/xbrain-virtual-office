import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { useSocialStore } from '../../modules/social';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { getWorkingStatusDefinition } from '../../world/config/officeContent';
import { remoteScreenAnchors } from '../../world/engine/playerRuntime';
import { SPEECH_BUBBLE_DURATION_MS } from '../../kernel/types/social';
import type { NetworkPlayerSnapshot } from '../../kernel/types/world';
import { FOCUS_RING } from '../hud/hudTheme';

interface NameplateBinding {
  anchor: RefObject<HTMLDivElement | null>;
  bubble: RefObject<HTMLDivElement | null>;
  expiresAt: RefObject<number>;
  visible?: boolean;
  x?: number;
  y?: number;
}

type RegisterNameplate = (id: string, binding: NameplateBinding) => () => void;

function RemotePlayerNameplateItem({
  player,
  register,
}: {
  player: NetworkPlayerSnapshot;
  register: RegisterNameplate;
}) {
  const selectCharacter = useOfficeOverlayStore((s) => s.selectCharacter);
  const isSelected = useOfficeOverlayStore((s) => s.selectedCharacterId === player.id);
  const anchorRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const lastMessage = useSocialStore((state) => {
    for (let index = state.chatMessages.length - 1; index >= 0; index--) {
      const message = state.chatMessages[index];
      if (message.senderId === player.id && !message.isSystem) return message;
    }
    return undefined;
  });
  const bubble =
    player.speechBubble ??
    (lastMessage && {
      text: lastMessage.text,
      expiresAt: lastMessage.timestamp + SPEECH_BUBBLE_DURATION_MS,
    });
  const bubbleExpiry = useRef(0);
  bubbleExpiry.current = bubble?.expiresAt ?? 0;

  useEffect(
    () =>
      register(player.id, {
        anchor: anchorRef,
        bubble: bubbleRef,
        expiresAt: bubbleExpiry,
      }),
    [player.id, register],
  );

  const statusDef = getWorkingStatusDefinition(player.workingStatus ?? 'available');

  return (
    <div
      ref={anchorRef}
      style={{ visibility: 'hidden', willChange: 'transform' }}
      className="pointer-events-none fixed left-0 top-0 z-[4] flex flex-col items-center gap-1 select-none"
    >
      {bubble && (
        <div
          ref={bubbleRef}
          data-testid={`remote-speech-${player.id}`}
          className="relative w-max min-w-[110px] max-w-[215px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-center text-[11px] font-medium leading-snug text-slate-900 shadow-md"
        >
          <span className="block break-words">{bubble.text}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-300 bg-white"
          />
        </div>
      )}

      <button
        type="button"
        data-testid={`remote-tag-${player.id}`}
        data-character-trigger={player.id}
        aria-haspopup="dialog"
        aria-expanded={isSelected}
        onClick={(e) => {
          e.stopPropagation();
          selectCharacter(player.id);
          e.currentTarget.blur();
        }}
        className={`pointer-events-auto flex min-h-7 items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide shadow-sm transition-colors whitespace-nowrap ${FOCUS_RING} ${
          isSelected
            ? 'border-blue-400 bg-blue-900/95 text-white'
            : 'border-slate-700/60 bg-slate-900/88 text-white hover:bg-slate-800'
        }`}
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: statusDef.color }}
        />
        <span>{player.nickname}</span>
      </button>
    </div>
  );
}

/**
 * Pure React DOM overlay tracking all remote players / demo NPCs (zero Drei <Html>).
 */
export function RemoteNameplatesOverlay() {
  const remotePlayers = useSocialStore((s) => s.remotePlayers);
  const bindings = useRef(new Map<string, NameplateBinding>());
  const register = useCallback<RegisterNameplate>((id, binding) => {
    bindings.current.set(id, binding);
    return () => {
      bindings.current.delete(id);
    };
  }, []);
  const hasPlayers = remotePlayers.length > 0;

  useEffect(() => {
    if (!hasPlayers) return;
    const sync = () => {
      const now = Date.now();
      for (const [id, binding] of bindings.current) {
        const { anchor, bubble, expiresAt } = binding;
        const bubbleHidden = expiresAt.current <= now;
        if (bubble.current && bubble.current.hidden !== bubbleHidden) bubble.current.hidden = bubbleHidden;
        if (!anchor.current) continue;
        const projected = remoteScreenAnchors.get(id);
        const visible = projected?.visible ?? false;
        if (binding.visible !== visible) {
          anchor.current.style.visibility = visible ? 'visible' : 'hidden';
          binding.visible = visible;
        }
        if (projected?.visible) {
          const x = Math.round(projected.screenX * 2) / 2;
          const y = Math.round(projected.screenY * 2) / 2;
          if (x !== binding.x || y !== binding.y) {
            anchor.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate3d(-50%, -100%, 0)`;
            binding.x = x;
            binding.y = y;
          }
        }
      }
      frame = window.requestAnimationFrame(sync);
    };
    let frame = window.requestAnimationFrame(sync);
    return () => window.cancelAnimationFrame(frame);
  }, [hasPlayers]);

  return remotePlayers.map((player) => (
    <RemotePlayerNameplateItem key={player.id} player={player} register={register} />
  ));
}
