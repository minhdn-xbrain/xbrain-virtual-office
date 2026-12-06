import { isMarketListing } from '../../src/infrastructure/persistence/officeSaveValidation';
import { MARKET_RESULT_LIMIT, type MarketListing } from '../../src/kernel/types/marketplace';
const marketJson = (
  includeHold: boolean,
) => `json_object('id', listing_id, 'sellerId', seller_id, 'sellerName', seller_name,
  'itemId', item_id, 'itemName', item_name, 'quantity', quantity, 'price', price, 'feePercent', fee_percent, 'status', status,
  'createdAt', created_at, 'expiresAt', expires_at, 'settledAt', settled_at,
  'partial', json(partial_terms),
  'enhancement', json_extract(asset_snapshot, '$.enhancement'), 'heldAsset', ${includeHold ? 'json(asset_snapshot)' : 'NULL'})`;

export const marketProjection = `(SELECT json_group_array(${marketJson(false)})
  FROM (SELECT *, seller_id = p.player_id AS viewer_owned FROM marketplace_listings
    WHERE status = 'open' OR seller_id = p.player_id
    ORDER BY status = 'open' DESC, viewer_owned DESC, created_at DESC, listing_id DESC LIMIT ${MARKET_RESULT_LIMIT}) listings
) AS market_listings`;

export async function findMarketListing(db: D1Database, id: string): Promise<MarketListing | null> {
  const raw = await db
    .prepare(`SELECT ${marketJson(true)} AS listing FROM marketplace_listings WHERE listing_id = ?`)
    .bind(id)
    .first<string>('listing');
  if (!raw) return null;
  const listing: unknown = JSON.parse(raw);
  if (!isMarketListing(listing)) throw new Error('Invalid persisted listing');
  return listing;
}
export async function openMarketCount(db: D1Database, sellerId: string) {
  return (
    (await db
      .prepare("SELECT count(*) AS count FROM marketplace_listings WHERE seller_id = ? AND status = 'open'")
      .bind(sellerId)
      .first<number>('count')) ?? 0
  );
}
export async function activeMarketSeller(db: D1Database, sellerId: string) {
  return Boolean(
    await db
      .prepare("SELECT 1 AS active FROM employee_accounts WHERE id = ? AND status = 'active'")
      .bind(sellerId)
      .first<number>('active'),
  );
}
export function marketWrites(
  db: D1Database,
  before: MarketListing | null,
  listing: MarketListing,
): D1PreparedStatement[] {
  return before
    ? [
        listing.status === 'open'
          ? db
              .prepare(
                'UPDATE marketplace_listings SET quantity = ?, price = ?, partial_terms = ? WHERE listing_id = ?',
              )
              .bind(listing.quantity, listing.price, JSON.stringify(listing.partial), before.id)
          : db
              .prepare(
                'UPDATE marketplace_listings SET status = ?, settled_at = ?, partial_terms = ? WHERE listing_id = ?',
              )
              .bind(
                listing.status,
                listing.settledAt,
                listing.partial ? JSON.stringify(listing.partial) : null,
                before.id,
              ),
      ]
    : [
        db
          .prepare(
            `INSERT INTO marketplace_listings (listing_id, seller_id, seller_name, item_id, item_name,
        quantity, price, status, created_at, expires_at, settled_at, asset_snapshot, fee_percent, partial_terms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            listing.id,
            listing.sellerId,
            listing.sellerName,
            listing.itemId,
            listing.itemName,
            listing.quantity,
            listing.price,
            listing.status,
            listing.createdAt,
            listing.expiresAt,
            listing.settledAt,
            listing.heldAsset ? JSON.stringify(listing.heldAsset) : null,
            listing.feePercent ?? 5,
            listing.partial ? JSON.stringify(listing.partial) : null,
          ),
      ];
}
