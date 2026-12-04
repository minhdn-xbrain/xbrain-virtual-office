import { officeBusinessTime } from '../../../../app/officeBusinessClock';
import { create } from 'zustand';
import type { HiddenObjectSpawn, SeasonalEventId } from '../../../../kernel/types/activity';
import type { OfficeWorldState, PlayerProfileState } from '../../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';
import { createQuestsActions } from '../services/clientActions';
import { getLocalDateKey } from '../../../../kernel/types/dateKeys';
import { createInitialDailyQuests, getDailyHiddenObjects } from '../domain/dailyQuests';
import { createInitialCommunityGoal } from '../domain/communityGoal';

let cachedHiddenDateKey = '';
let cachedCollectedDateKey = '';
let cachedCollectedIdsRef: readonly string[] | null = null;
let cachedRemainingHidden: HiddenObjectSpawn[] = [];

let officeClient: OfficeClientPort;

export function connectQuestsClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface QuestsState extends ReturnType<typeof createQuestsActions> {
  questsDateKey: string;
  quests: PlayerProfileState['quests'];
  collectedHiddenIdsDateKey: string;
  collectedHiddenIds: string[];
  communityGoal: OfficeWorldState['communityGoal'];
  activeSeasonalEvent: SeasonalEventId;
  activeLivingTab: 'quests' | 'achievements' | 'events' | 'community';
  setActiveLivingTab: (tab: 'quests' | 'achievements' | 'events' | 'community') => void;
  getRemainingDailyHiddenObjects: () => HiddenObjectSpawn[];
}

export const useQuestsStore = create<QuestsState>((set, get) => ({
  questsDateKey: '',
  quests: createInitialDailyQuests(),
  collectedHiddenIdsDateKey: '',
  collectedHiddenIds: [],
  communityGoal: createInitialCommunityGoal(true),
  activeSeasonalEvent: 'normal',
  activeLivingTab: 'quests',

  setActiveLivingTab: (tab) => set({ activeLivingTab: tab }),

  getRemainingDailyHiddenObjects: () => {
    const profile = get();
    const { now, timeZone } = officeBusinessTime();
    const todayKey = getLocalDateKey(now, timeZone);
    if (
      cachedHiddenDateKey === todayKey &&
      cachedCollectedDateKey === profile.collectedHiddenIdsDateKey &&
      cachedCollectedIdsRef === profile.collectedHiddenIds
    ) {
      return cachedRemainingHidden;
    }

    const all = getDailyHiddenObjects(todayKey);
    const remaining =
      profile.collectedHiddenIdsDateKey !== todayKey || profile.collectedHiddenIds.length === 0
        ? all
        : (() => {
            const collected = new Set(profile.collectedHiddenIds);
            return all.filter((o) => !collected.has(o.id));
          })();

    cachedHiddenDateKey = todayKey;
    cachedCollectedDateKey = profile.collectedHiddenIdsDateKey;
    cachedCollectedIdsRef = profile.collectedHiddenIds;
    cachedRemainingHidden = remaining;
    return remaining;
  },
  ...createQuestsActions(() => officeClient),
}));
