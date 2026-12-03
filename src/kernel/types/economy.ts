import type { MiniGameId } from './activity';

export interface DailyCapsState {
  dateKey: string; // YYYY-MM-DD
  gameCoinsEarned: number;
  lastRewardAtByGame: Partial<Record<MiniGameId, number>>;
}

export interface WalletTransaction {
  id: string;
  idempotencyKey: string;
  type: 'earn' | 'spend';
  amount: number;
  source:
    | 'initial_grant'
    | 'shop_purchase'
    | 'gomoku'
    | 'snake'
    | 'tetris'
    | 'memory'
    | 'daily_quest'
    | 'hidden_object'
    | 'achievement'
    | 'gift_bonus'
    | 'community_goal';
  labelVi: string;
  createdAt: number;
}
