CREATE TABLE marketplace_listings (
  listing_id TEXT PRIMARY KEY,
  seller_id TEXT NOT NULL REFERENCES employee_accounts(id) ON DELETE RESTRICT,
  seller_name TEXT NOT NULL,
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 20),
  price INTEGER NOT NULL CHECK (typeof(price) = 'integer' AND price BETWEEN 1 AND 100000),
  status TEXT NOT NULL CHECK (status IN ('open','sold','cancelled','expired')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  settled_at INTEGER,
  CHECK ((status = 'open') = (settled_at IS NULL))
);
CREATE INDEX market_open_recent ON marketplace_listings(status, created_at DESC);
CREATE INDEX market_seller_recent ON marketplace_listings(seller_id, created_at DESC);
CREATE INDEX market_open_expiry ON marketplace_listings(expires_at) WHERE status = 'open';
CREATE TRIGGER marketplace_transition BEFORE UPDATE OF status ON marketplace_listings
  WHEN OLD.status <> 'open' OR NEW.status = 'open'
BEGIN SELECT RAISE(ABORT, 'MARKET_LISTING_ALREADY_SETTLED'); END;
CREATE TRIGGER marketplace_sale_active_seller BEFORE UPDATE OF status ON marketplace_listings
  WHEN NEW.status = 'sold' AND NOT EXISTS(SELECT 1 FROM employee_accounts WHERE id = OLD.seller_id AND status = 'active')
BEGIN SELECT RAISE(ABORT, 'MARKET_INACTIVE_SELLER'); END;
