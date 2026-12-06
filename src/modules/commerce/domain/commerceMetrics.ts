import type { AssetGift } from '../../../kernel/types/assetGift';
import { COMMERCE_METRICS_DAYS, type CommerceMetrics } from '../../../kernel/types/economy';
import { MARKET_FEE_PERCENT, type MarketListing } from '../../../kernel/types/marketplace';
import type { PlayerProfileState } from '../../../kernel/ports/officeSave';

export function computeLocalCommerceMetrics(
  profiles: readonly PlayerProfileState[],
  gifts: readonly AssetGift[],
  market: readonly MarketListing[],
  now: number,
): CommerceMetrics {
  const since = now - COMMERCE_METRICS_DAYS * 86400000;
  const recentOrders = profiles
    .flatMap((profile) => profile.recentShopOrders ?? [])
    .filter((row) => row.createdAt >= since);
  const purchases = profiles.flatMap((profile) => profile.transactions).filter((row) => row.createdAt >= since);
  const sales = market.filter((row) => !row.partial && row.status === 'sold' && (row.settledAt ?? 0) >= since);
  const partialSales = purchases.filter((row) => row.source === 'market_purchase' && row.marketFulfillment);
  return {
    boundedHistory: true,
    orders: recentOrders.length,
    shopCoins: purchases
      .filter((row) => row.source === 'shop_purchase' || row.source === 'shop_gift')
      .reduce((n, row) => n + row.amount, 0),
    gifts: gifts.filter((row) => row.createdAt >= since).length,
    refunds: purchases.filter((row) => row.source === 'shop_gift_refund').reduce((n, row) => n + row.amount, 0),
    marketSales: sales.length + partialSales.length,
    marketFees:
      sales.reduce((n, row) => n + Math.floor((row.price * (row.feePercent ?? MARKET_FEE_PERCENT)) / 100), 0) +
      partialSales.reduce((n, row) => n + (row.marketFulfillment?.fee ?? 0), 0),
  };
}
