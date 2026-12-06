import { isShopOffer } from '../../src/infrastructure/persistence/officeSaveValidation';
import type { ShopOffer } from '../../src/kernel/types/shopOffer';
const offerFields = `json_object('id', offer_id, 'itemId', item_id, 'section', section, 'unitPrice', unit_price,
  'stockLimit', stock_limit, 'perBuyerLimit', per_buyer_limit, 'sold', sold, 'startsAt', starts_at, 'endsAt', ends_at,
  'revision', revision, 'active', json(CASE active WHEN 1 THEN 'true' ELSE 'false' END),
  'bundleLines', json(bundle_json), 'rotation', rotation, 'eventId', event_id)`;
export const shopOfferProjection = `(SELECT json_group_array(${offerFields})
  FROM (SELECT * FROM shop_offers ORDER BY active = 1 AND ends_at > unixepoch('now') * 1000 DESC, starts_at DESC, offer_id DESC LIMIT 100) offers
) AS shop_offer_json`;

export async function findShopOffer(db: D1Database, id: string): Promise<ShopOffer | null> {
  const value = await db
    .prepare(`SELECT ${offerFields} AS offer FROM shop_offers WHERE offer_id = ?`)
    .bind(id)
    .first<string>('offer');
  if (!value) return null;
  const offer: unknown = JSON.parse(value);
  if (!isShopOffer(offer)) throw new Error('Invalid shop offer');
  return offer;
}
export async function shopOfferRedeemed(db: D1Database, id: string, player: string) {
  return (
    (await db
      .prepare('SELECT quantity FROM shop_offer_usage WHERE offer_id = ? AND player_id = ?')
      .bind(id, player)
      .first<number>('quantity')) ?? 0
  );
}
export function shopOfferWrites(
  db: D1Database,
  player: string,
  before: ShopOffer | null,
  offer: ShopOffer,
  quantity: number,
) {
  if (!before)
    return [
      db
        .prepare(
          `INSERT INTO shop_offers (offer_id, item_id, section, unit_price, stock_limit, per_buyer_limit, sold,
      starts_at, ends_at, revision, active, bundle_json, rotation, event_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          offer.id,
          offer.itemId,
          offer.section,
          offer.unitPrice,
          offer.stockLimit,
          offer.perBuyerLimit,
          offer.sold,
          offer.startsAt,
          offer.endsAt,
          offer.revision,
          Number(offer.active),
          offer.bundleLines ? JSON.stringify(offer.bundleLines) : null,
          offer.rotation ?? 'once',
          offer.eventId ?? null,
        ),
    ];
  return [
    db
      .prepare(
        `UPDATE shop_offers SET item_id = ?, section = ?, unit_price = ?, stock_limit = ?, per_buyer_limit = ?,
      sold = ?, starts_at = ?, ends_at = ?, revision = ?, active = ?, bundle_json = ?, rotation = ?, event_id = ? WHERE offer_id = ?`,
      )
      .bind(
        offer.itemId,
        offer.section,
        offer.unitPrice,
        offer.stockLimit,
        offer.perBuyerLimit,
        offer.sold,
        offer.startsAt,
        offer.endsAt,
        offer.revision,
        Number(offer.active),
        offer.bundleLines ? JSON.stringify(offer.bundleLines) : null,
        offer.rotation ?? 'once',
        offer.eventId ?? null,
        offer.id,
      ),
    ...(quantity < 0
      ? [
          db
            .prepare('DELETE FROM shop_offer_usage WHERE offer_id = ? AND player_id = ? AND quantity = ?')
            .bind(offer.id, player, -quantity),
          db
            .prepare(
              'UPDATE shop_offer_usage SET quantity = quantity + ? WHERE offer_id = ? AND player_id = ? AND quantity > ?',
            )
            .bind(quantity, offer.id, player, -quantity),
        ]
      : quantity === 0
        ? []
        : [
            db
              .prepare(
                `INSERT INTO shop_offer_usage (offer_id, player_id, quantity) VALUES (?, ?, ?)
      ON CONFLICT(offer_id, player_id) DO UPDATE SET quantity = quantity + excluded.quantity`,
              )
              .bind(offer.id, player, quantity),
          ]),
  ];
}
