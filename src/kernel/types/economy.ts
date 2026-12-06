import type { MiniGameId } from './activity';

export interface CommerceEconomyPolicy {
  revision: number;
  marketFeePercent: number;
  giftLifetimeDays?: number;
  gestureReward: number;
  rewardedGesturesPerDay: number;
}
export const DEFAULT_COMMERCE_POLICY: Readonly<CommerceEconomyPolicy> = {
  revision: 0,
  marketFeePercent: 5,
  giftLifetimeDays: 30,
  gestureReward: 0,
  rewardedGesturesPerDay: 0,
};

export const COMMERCE_METRICS_DAYS = 30;
export interface CommerceMetrics {
  boundedHistory: boolean;
  orders: number;
  shopCoins: number;
  gifts: number;
  refunds: number;
  marketSales: number;
  marketFees: number;
}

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
  marketFulfillment?: { listingId: string; quantity: number; fee: number };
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
    | 'community_goal'
    | 'collection_reward'
    | 'shop_gift'
    | 'shop_gift_refund'
    | 'market_purchase'
    | 'market_sale'
    | 'trade_hold'
    | 'trade_settlement'
    | 'trade_refund'
    | 'asset_enhancement'
    | 'crafting_fee';
  labelVi: string;
  createdAt: number;
}
