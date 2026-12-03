import { useAchievementsStore, getAchievementDefinition } from '../../modules/activities/achievements';
import { useIdentityStore } from '../../modules/identity';
import { useSocialStore } from '../../modules/social';
import { useEffect, useMemo, useRef } from 'react';
import { EMOTES } from '../../world/config/avatars';
import { getWorkingStatusDefinition } from '../../world/config/officeContent';

import { playerRuntime } from '../../world/engine/playerRuntime';
import { useWorldStore } from '../../world/store/useWorldStore';

/**
 * Floating 3D-tracked nickname, working status indicator, emote badge, and 6-second speech bubble
 * rendered directly in the standard React DOM tree (zero Drei <Html>).
 * Caches last projected coordinates so idle frames perform zero DOM style mutations.
 */
export function PlayerNameplateOverlay() {
  const nickname = useIdentityStore((s) => s.nickname);
  const workingStatus = useIdentityStore((s) => s.workingStatus);
  const speechBubble = useSocialStore((s) => s.speechBubble);
  const activeEmote = useSocialStore((s) => s.activeEmote);
  const cameraMode = useWorldStore((s) => s.cameraMode);
  const activeBadgeId = useAchievementsStore((s) => s.activeBadgeId);
  const activeBadge = useMemo(() => getAchievementDefinition(activeBadgeId), [activeBadgeId]);

  const anchorRef = useRef<HTMLDivElement>(null);

  const activeEmoteDef = useMemo(
    () => (activeEmote ? EMOTES.find((e) => e.type === activeEmote.type) ?? null : null),
    [activeEmote],
  );
  const statusDef = useMemo(
    () => getWorkingStatusDefinition(workingStatus),
    [workingStatus],
  );

  useEffect(() => {
    if (cameraMode === 'firstPerson') return;

    let rafId = 0;
    let lastVisible: boolean | null = null;
    let lastX = Number.NaN;
    let lastY = Number.NaN;

    const syncPosition = () => {
      const el = anchorRef.current;
      if (el) {
        const vis = playerRuntime.screenVisible;
        if (vis) {
          const rx = Math.round(playerRuntime.screenX * 2) / 2;
          const ry = Math.round(playerRuntime.screenY * 2) / 2;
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
      rafId = window.requestAnimationFrame(syncPosition);
    };

    rafId = window.requestAnimationFrame(syncPosition);
    return () => window.cancelAnimationFrame(rafId);
  }, [cameraMode]);

  if (cameraMode === 'firstPerson') return null;

  const displayName = nickname.trim() || 'Khách';

  return (
    <div
      ref={anchorRef}
      style={{
        opacity: 0,
        willChange: 'transform',
      }}
      className="pointer-events-none fixed left-0 top-0 z-[5] flex flex-col items-center gap-1.5 select-none"
    >
      {speechBubble && (
        <div
          data-testid="player-speech-bubble"
          className="relative w-max min-w-[120px] max-w-[230px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-center text-xs font-medium leading-snug text-slate-900 shadow-md"
        >
          <span className="block break-words">{speechBubble.text}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-slate-300 bg-white"
          />
        </div>
      )}

      {activeEmoteDef && (
        <div
          data-testid="player-emote-badge"
          className="rounded-md px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-sm whitespace-nowrap"
          style={{ backgroundColor: activeEmoteDef.accentColor }}
        >
          {activeEmoteDef.labelVi}
        </div>
      )}

      <div
        data-testid="player-nickname-tag"
        className="flex items-center gap-1.5 rounded-md border border-slate-700/60 bg-slate-900/92 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white shadow-sm whitespace-nowrap"
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: statusDef.color }}
        />
        <span>{displayName}</span>
        {activeBadge && (
          <span
            data-testid="player-nameplate-badge"
            className="rounded px-1 py-0.2 text-[9px] font-bold text-white"
            style={{ backgroundColor: activeBadge.badgeColor }}
          >
            {activeBadge.badgeLabelVi}
          </span>
        )}
      </div>
    </div>
  );
}
