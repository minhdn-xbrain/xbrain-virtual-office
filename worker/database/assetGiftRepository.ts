import { isAssetGift } from '../../src/infrastructure/persistence/officeSaveValidation';
import type { AssetGift, AssetGiftParty } from '../../src/kernel/types/assetGift';

const giftJson = `json_object(
  'id', gift_id, 'sender', json_object('id', sender_id, 'displayName', sender_name),
  'recipient', json_object('id', recipient_id, 'displayName', recipient_name),
  'source', source, 'campaignId', campaign_id, 'recognition', recognition, 'thankedAt', thanked_at,
  'shopOffer', json(CASE WHEN source_offer_id IS NOT NULL THEN json_object('id', source_offer_id,
    'revision', source_offer_revision, 'units', source_offer_units) ELSE NULL END), 'status', status, 'message', message, 'wrapping', wrapping,
  'createdAt', created_at, 'expiresAt', expires_at, 'settledAt', settled_at, 'totalPaid', total_paid,
  'lines', json((SELECT json_group_array(json_object(
    'itemId', item_id, 'nameVi', item_name, 'quantity', quantity, 'unitPrice', unit_price, 'heldAsset', json(asset_snapshot), 'purchasedAsset', json(purchased_snapshot)
  ) ORDER BY position) FROM asset_gift_lines WHERE gift_id = g.gift_id)),
  'trade', json((SELECT json_object('offerCoins', terms.offer_coins, 'requestCoins', terms.request_coins,
    'requested', json((SELECT json_group_array(json_object('itemId', l.item_id, 'nameVi', l.item_name,
      'quantity', l.quantity, 'unitPrice', 0, 'instance', json(l.asset_selection)) ORDER BY l.position) FROM asset_trade_requested_lines l WHERE l.gift_id = g.gift_id)))
    FROM asset_trade_terms terms WHERE terms.gift_id = g.gift_id))
)`;

export const giftBoxProjection = `(SELECT json_group_array(${giftJson})
  FROM (SELECT * FROM asset_gifts WHERE sender_id = p.player_id OR recipient_id = p.player_id
    ORDER BY status = 'pending' DESC, created_at DESC, gift_id DESC LIMIT 100) g
) AS asset_gifts`;

export async function findGiftRecipientById(db: D1Database, id: string): Promise<AssetGiftParty | null> {
  return db
    .prepare("SELECT id, display_name AS displayName FROM employee_accounts WHERE id = ? AND status = 'active'")
    .bind(id)
    .first<AssetGiftParty>();
}

export async function findGiftRecipient(db: D1Database, username: string): Promise<AssetGiftParty | null> {
  return db
    .prepare(
      "SELECT id, display_name AS displayName FROM employee_accounts WHERE lower(username) = ? AND status = 'active'",
    )
    .bind(username)
    .first<AssetGiftParty>();
}

export async function giftCampaignExists(db: D1Database, id: string) {
  return (await db.prepare('SELECT 1 FROM asset_gifts WHERE campaign_id = ? LIMIT 1').bind(id).first()) !== null;
}

export async function pendingSentGiftCount(db: D1Database, senderId: string): Promise<number> {
  return (
    (await db
      .prepare("SELECT count(*) AS count FROM asset_gifts WHERE sender_id = ? AND status = 'pending'")
      .bind(senderId)
      .first<number>('count')) ?? 0
  );
}

export async function findGiftForViewer(db: D1Database, giftId: string, viewerId: string): Promise<AssetGift | null> {
  const raw = await db
    .prepare(
      `SELECT ${giftJson} AS gift FROM asset_gifts g
    WHERE gift_id = ? AND (sender_id = ? OR recipient_id = ?)`,
    )
    .bind(giftId, viewerId, viewerId)
    .first<string>('gift');
  if (!raw) return null;
  const gift: unknown = JSON.parse(raw);
  if (!isAssetGift(gift)) throw new Error('Invalid persisted gift');
  return gift;
}

export function giftWrites(db: D1Database, previous: AssetGift | null, gift: AssetGift): D1PreparedStatement[] {
  if (previous) {
    if (previous.status === gift.status && previous.thankedAt == null && gift.thankedAt != null) {
      return [
        db
          .prepare('UPDATE asset_gifts SET thanked_at = ? WHERE gift_id = ? AND thanked_at IS NULL')
          .bind(gift.thankedAt, previous.id),
      ];
    }
    return [
      db
        .prepare('UPDATE asset_gifts SET status = ?, settled_at = ? WHERE gift_id = ?')
        .bind(gift.status, gift.settledAt, previous.id),
    ];
  }
  return [
    db
      .prepare(
        `INSERT INTO asset_gifts (gift_id, sender_id, recipient_id, sender_name, recipient_name, source,
      status, message, wrapping, created_at, expires_at, settled_at, total_paid, campaign_id, source_offer_id, source_offer_revision, source_offer_units, recognition)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        gift.id,
        gift.sender.id,
        gift.recipient.id,
        gift.sender.displayName,
        gift.recipient.displayName,
        gift.source,
        gift.status,
        gift.message,
        gift.wrapping,
        gift.createdAt,
        gift.expiresAt,
        gift.settledAt,
        gift.totalPaid,
        gift.campaignId ?? null,
        gift.shopOffer?.id ?? null,
        gift.shopOffer?.revision ?? null,
        gift.shopOffer?.units ?? null,
        gift.recognition ?? null,
      ),
    ...gift.lines.map((line, position) =>
      db
        .prepare(
          'INSERT INTO asset_gift_lines (gift_id, position, item_id, item_name, quantity, unit_price, asset_snapshot, purchased_snapshot) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(
          gift.id,
          position,
          line.itemId,
          line.nameVi,
          line.quantity,
          line.unitPrice,
          line.heldAsset ? JSON.stringify(line.heldAsset) : null,
          line.purchasedAsset ? JSON.stringify(line.purchasedAsset) : null,
        ),
    ),
    ...(gift.trade
      ? [
          db
            .prepare('INSERT INTO asset_trade_terms (gift_id, offer_coins, request_coins) VALUES (?, ?, ?)')
            .bind(gift.id, gift.trade.offerCoins, gift.trade.requestCoins),
          ...gift.trade.requested.map((line, position) =>
            db
              .prepare(
                'INSERT INTO asset_trade_requested_lines (gift_id, position, item_id, item_name, quantity, asset_selection) VALUES (?, ?, ?, ?, ?, ?)',
              )
              .bind(
                gift.id,
                position,
                line.itemId,
                line.nameVi,
                line.quantity,
                line.instance ? JSON.stringify(line.instance) : null,
              ),
          ),
        ]
      : []),
  ];
}
