import { create } from 'zustand';
import type { AchievementId } from '../../../../kernel/types/activity';
import type { PlayerProfileState } from '../../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';
import { createAchievementsActions } from '../services/clientActions';

let officeClient: OfficeClientPort;

export function connectAchievementsClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface AchievementsState extends ReturnType<typeof createAchievementsActions> {
  activeBadgeId: AchievementId | null;
  unlockedAchievements: AchievementId[];
  claimedAchievements: AchievementId[];
  stats: PlayerProfileState['stats'];
}

export const useAchievementsStore = create<AchievementsState>(() => ({
  activeBadgeId: null,
  unlockedAchievements: [],
  claimedAchievements: [],
  stats: {
    gamesPlayed: 0,
    gamesWon: 0,
    itemsPurchased: 0,
    decorPlacedCount: 0,
    hiddenObjectsFound: 0,
    giftsSent: 0,
    wavesSent: 0,
    overtimeMinutes: 0,
  },

  ...createAchievementsActions(() => officeClient),
}));
