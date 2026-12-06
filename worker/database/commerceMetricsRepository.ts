import { COMMERCE_METRICS_DAYS, type CommerceMetrics } from '../../src/kernel/types/economy';

export async function loadCommerceMetrics(db: D1Database, at: number): Promise<CommerceMetrics> {
  const since = at - COMMERCE_METRICS_DAYS * 86400000;
  const [ledger, counts] = await db.batch<Record<string, number>>([
    db
      .prepare(
        `
      SELECT coalesce(sum(CASE WHEN json_extract(payload,'$.source') IN ('shop_purchase','shop_gift')
        THEN json_extract(payload,'$.amount') ELSE 0 END), 0) AS shopCoins,
        coalesce(sum(CASE WHEN json_extract(payload,'$.source') = 'shop_gift_refund'
        THEN json_extract(payload,'$.amount') ELSE 0 END), 0) AS refunds,
        count(json_extract(payload,'$.marketFulfillment')) AS partialSales,
        coalesce(sum(json_extract(payload,'$.marketFulfillment.fee')), 0) AS partialFees
      FROM transactions WHERE created_at >= ?
    `,
      )
      .bind(since),
    db
      .prepare(
        `
      SELECT (SELECT count(*) FROM shop_orders WHERE created_at >= ?) AS orders,
        (SELECT count(*) FROM asset_gifts WHERE created_at >= ?) AS gifts,
        count(*) AS marketSales, coalesce(sum(CAST(price * fee_percent / 100 AS INTEGER)),0) AS marketFees
      FROM marketplace_listings WHERE partial_terms IS NULL AND status = 'sold' AND settled_at >= ?
    `,
      )
      .bind(since, since, since),
  ]);
  const transactions = ledger.results[0];
  const sales = counts.results[0];
  return {
    boundedHistory: false,
    shopCoins: transactions?.shopCoins ?? 0,
    refunds: transactions?.refunds ?? 0,
    orders: sales?.orders ?? 0,
    gifts: sales?.gifts ?? 0,
    marketSales: (sales?.marketSales ?? 0) + (transactions?.partialSales ?? 0),
    marketFees: (sales?.marketFees ?? 0) + (transactions?.partialFees ?? 0),
  };
}
