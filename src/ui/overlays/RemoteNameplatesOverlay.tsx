import { useOfficeOverlayStore } from '../overlay/useOfficeOverlayStore';
import { useSocialStore } from '../../modules/social';
import { useEffect, useRef } from 'react';
import { getWorkingStatusDefinition } from '../../world/config/officeContent';
import { remoteScreenAnchors } from '../../world/engine/playerRuntime';
import type { NetworkPlayerSnapshot } from '../../kernel/types/world';
import { FOCUS_RING } from '../hud/hudTheme';

function RemotePlayerNameplateItem({ player }: { player: NetworkPlayerSnapshot }) {
  const selectCharacter = useOfficeOverlayStore((s) => s.selectCharacter);
  const isSelected = useOfficeOverlayStore((s) => s.selectedCharacterId === player.id);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;
    let lastVisible: boolean | null = null;
    let lastX = Number.NaN;
    let lastY = Number.NaN;

    const sync = () => {
      const el = anchorRef.current;
      const anchor = remoteScreenAnchors.get(player.id);
      if (el) {
        if (anchor && anchor.visible) {
          const rx = Math.round(anchor.screenX * 2) / 2;
          const ry = Math.round(anchor.screenY * 2) / 2;
          if (lastVisible !== true) {
            el.style.opacity = '1';
            lastVisible = true;
          }
          if (rx !== lastX || ry !== lastY) {
            lastX = rx;
            lastY = ry;
            el.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate3d(-50%, -100%, 0)`;
          }
        } else if (lastVisible !== false) {
          el.style.opacity = '0';
          lastVisible = false;
        }
      }
      rafId = window.requestAnimationFrame(sync);
    };
    rafId = window.requestAnimationFrame(sync);
    return () => window.cancelAnimationFrame(rafId);
  }, [player.id]);

  const statusDef = getWorkingStatusDefinition(player.workingStatus ?? 'available');

  return (
    <div
      ref={anchorRef}
      style={{ opacity: 0, willChange: 'transform' }}
      className="pointer-events-none fixed left-0 top-0 z-[4] flex flex-col items-center gap-1 select-none"
    >
      {player.speechBubble && (
        <div
          data-testid={`remote-speech-${player.id}`}
          className="relative w-max min-w-[110px] max-w-[215px] rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-center text-[11px] font-medium leading-snug text-slate-900 shadow-md"
        >
          <span className="block break-words">{player.speechBubble.text}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-300 bg-white"
          />
        </div>
      )}

      <button
        type="button"
        data-testid={`remote-tag-${player.id}`}
        onClick={(e) => {
          e.stopPropagation();
          selectCharacter(player.id);
          e.currentTarget.blur();
        }}
        className={`pointer-events-auto flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide shadow-sm transition-colors whitespace-nowrap ${FOCUS_RING} ${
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
  if (remotePlayers.length === 0) return null;

  return (
    <>
      {remotePlayers.map((player) => (
        <RemotePlayerNameplateItem key={player.id} player={player} />
      ))}
    </>
  );
}
