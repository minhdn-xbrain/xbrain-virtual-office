import { create } from 'zustand';
import type { PlayerProfileState } from '../../../kernel/ports/officeSave';

interface EconomyState {
  walletBalance: number;
  transactions: PlayerProfileState['transactions'];
  dailyCaps: PlayerProfileState['dailyCaps'];
}

export const useWalletStore = create<EconomyState>(() => ({
  walletBalance: 0,
  transactions: [],
  dailyCaps: { dateKey: '', gameCoinsEarned: 0, lastRewardAtByGame: {} },
}));
