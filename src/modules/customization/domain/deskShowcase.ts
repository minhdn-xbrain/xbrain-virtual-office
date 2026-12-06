import {
  DESK_SHOWCASE_THEMES,
  MAX_SHOWCASE_TITLE,
  MAX_SHOWCASE_VOTES,
  type DeskLayout,
  type DeskShowcaseSettings,
  type DeskShowcaseVotes,
} from '../../../kernel/types/customization';
import { getIsoWeekKey } from '../../../kernel/types/dateKeys';

export function cleanShowcaseSettings(settings: DeskShowcaseSettings): DeskShowcaseSettings | undefined {
  if (typeof settings.title !== 'string' || /[\p{Cc}\p{Cf}]/u.test(settings.title)) return undefined;
  const title = settings.title.trim().replace(/\s+/g, ' ');
  if (!title || title.length > MAX_SHOWCASE_TITLE || !DESK_SHOWCASE_THEMES.includes(settings.theme)) return undefined;
  return { title, theme: settings.theme };
}

export function voteForDesk(
  layout: DeskLayout | undefined,
  actorId: string,
  votes: DeskShowcaseVotes | undefined,
  now: number,
  timeZone?: string,
) {
  if (!layout?.showcase || layout.ownerId === actorId) return undefined;
  const weekKey = getIsoWeekKey(now, timeZone);
  const deskIds = votes?.weekKey === weekKey ? votes.deskIds : [];
  if (deskIds.includes(layout.deskId) || deskIds.length >= MAX_SHOWCASE_VOTES) return undefined;
  const prior = layout.showcaseScore;
  const total = (prior?.total ?? 0) + 1;
  const weekly = (prior?.weekKey === weekKey ? prior.weekly : 0) + 1;
  return {
    layout: { ...layout, version: layout.version + 1, showcaseScore: { weekKey, total, weekly }, updatedAt: now },
    votes: { weekKey, deskIds: [...deskIds, layout.deskId] },
    milestone: total === 5 || total === 25 || total === 100,
  };
}
