CREATE TABLE shop_offers (
  offer_id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  section TEXT NOT NULL CHECK (section IN ('featured','seasonal','collection')),
  unit_price INTEGER NOT NULL CHECK (typeof(unit_price) = 'integer' AND unit_price BETWEEN 0 AND 100000),
  stock_limit INTEGER NOT NULL CHECK (typeof(stock_limit) = 'integer' AND stock_limit BETWEEN 1 AND 100000),
  per_buyer_limit INTEGER NOT NULL CHECK (typeof(per_buyer_limit) = 'integer' AND per_buyer_limit BETWEEN 1 AND stock_limit),
  sold INTEGER NOT NULL CHECK (typeof(sold) = 'integer' AND sold BETWEEN 0 AND stock_limit),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  revision INTEGER NOT NULL CHECK (revision > 0),
  active INTEGER NOT NULL CHECK (active IN (0,1))
);
CREATE INDEX shop_offers_window ON shop_offers(active, starts_at, ends_at);
CREATE TABLE shop_offer_usage (
  offer_id TEXT NOT NULL REFERENCES shop_offers(offer_id),
  player_id TEXT NOT NULL REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity > 0),
  PRIMARY KEY (offer_id, player_id)
);
CREATE TRIGGER shop_offer_usage_insert BEFORE INSERT ON shop_offer_usage
 WHEN NEW.quantity > (SELECT per_buyer_limit FROM shop_offers WHERE offer_id=NEW.offer_id)
BEGIN SELECT RAISE(ABORT, 'SHOP_OFFER_BUYER_LIMIT'); END;
CREATE TRIGGER shop_offer_usage_update BEFORE UPDATE OF quantity ON shop_offer_usage
 WHEN NEW.quantity > (SELECT per_buyer_limit FROM shop_offers WHERE offer_id=NEW.offer_id)
BEGIN SELECT RAISE(ABORT, 'SHOP_OFFER_BUYER_LIMIT'); END;
