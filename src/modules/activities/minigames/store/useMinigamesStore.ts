import { create } from 'zustand';
import type { MiniGameId } from '../../../../kernel/types/activity';
import type { OfficeWorldState } from '../../../../kernel/ports/officeSave';
import type { OfficeClientPort } from '../../../../kernel/contracts/OfficeClientPort';
import { createMinigamesActions } from '../services/clientActions';

let officeClient: OfficeClientPort;

export function connectMinigamesClient(client: OfficeClientPort): void {
  officeClient = client;
}

interface MinigamesState extends ReturnType<typeof createMinigamesActions> {
  leaderboards: OfficeWorldState['leaderboards'];
  leaderboardPeriods?: OfficeWorldState['leaderboardPeriods'];
  leaderboardObservation?: { at: number; timeZone: string };
  activeGameTab: MiniGameId | 'leaderboard';
  setActiveGameTab: (tab: MiniGameId | 'leaderboard') => void;
}

export const useMinigamesStore = create<MinigamesState>((set) => ({
  leaderboards: { gomoku: [], snake: [], tetris: [], memory: [] },
  activeGameTab: 'gomoku',

  setActiveGameTab: (tab) => set({ activeGameTab: tab }),
  ...createMinigamesActions(() => officeClient),
}));
