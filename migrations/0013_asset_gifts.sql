CREATE TABLE asset_gifts (
  gift_id TEXT PRIMARY KEY,
  sender_id TEXT NOT NULL REFERENCES employee_accounts(id) ON DELETE RESTRICT,
  recipient_id TEXT NOT NULL REFERENCES employee_accounts(id) ON DELETE RESTRICT,
  sender_name TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('inventory', 'shop')),
  status TEXT NOT NULL CHECK (status IN ('pending','claimed','declined','cancelled','expired')),
  message TEXT NOT NULL CHECK (length(message) <= 240),
  wrapping TEXT NOT NULL CHECK (wrapping IN ('classic','celebration')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  settled_at INTEGER,
  total_paid INTEGER NOT NULL CHECK (typeof(total_paid) = 'integer' AND total_paid BETWEEN 0 AND 9007199254740991),
  CHECK (sender_id <> recipient_id),
  CHECK ((status = 'pending') = (settled_at IS NULL))
);
CREATE INDEX asset_gifts_sender_recent ON asset_gifts(sender_id, created_at DESC);
CREATE INDEX asset_gifts_recipient_recent ON asset_gifts(recipient_id, status, created_at DESC);
CREATE INDEX asset_gifts_pending_expiry ON asset_gifts(expires_at) WHERE status = 'pending';
CREATE TABLE asset_gift_lines (
  gift_id TEXT NOT NULL REFERENCES asset_gifts(gift_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 9),
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 20),
  unit_price INTEGER NOT NULL CHECK (typeof(unit_price) = 'integer' AND unit_price BETWEEN 0 AND 9007199254740991),
  PRIMARY KEY (gift_id, position),
  UNIQUE (gift_id, item_id)
);
CREATE TRIGGER asset_gift_active_accounts BEFORE INSERT ON asset_gifts
  WHEN NOT EXISTS(SELECT 1 FROM employee_accounts WHERE id = NEW.sender_id AND status = 'active')
    OR NOT EXISTS(SELECT 1 FROM employee_accounts WHERE id = NEW.recipient_id AND status = 'active')
BEGIN SELECT RAISE(ABORT, 'ASSET_GIFT_INACTIVE_ACCOUNT'); END;
CREATE TRIGGER asset_gift_pending_transition BEFORE UPDATE OF status ON asset_gifts
  WHEN OLD.status <> 'pending' OR NEW.status = 'pending'
BEGIN SELECT RAISE(ABORT, 'ASSET_GIFT_ALREADY_SETTLED'); END;
