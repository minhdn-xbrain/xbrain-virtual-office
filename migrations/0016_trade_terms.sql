-- Terms are separate from lifecycle rows and are inserted only when an offer is created.
CREATE TABLE asset_trade_terms (
  gift_id TEXT PRIMARY KEY REFERENCES asset_gifts(gift_id) ON DELETE CASCADE,
  offer_coins INTEGER NOT NULL CHECK (typeof(offer_coins) = 'integer' AND offer_coins BETWEEN 0 AND 100000),
  request_coins INTEGER NOT NULL CHECK (typeof(request_coins) = 'integer' AND request_coins BETWEEN 0 AND 100000)
);
CREATE TABLE asset_trade_requested_lines (
  gift_id TEXT NOT NULL REFERENCES asset_trade_terms(gift_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position BETWEEN 0 AND 9),
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 20),
  PRIMARY KEY (gift_id, position),
  UNIQUE (gift_id, item_id)
);
CREATE TRIGGER asset_trade_active_on_accept BEFORE UPDATE OF status ON asset_gifts
  WHEN NEW.status = 'claimed' AND EXISTS(SELECT 1 FROM asset_trade_terms WHERE gift_id = OLD.gift_id)
    AND (NOT EXISTS(SELECT 1 FROM employee_accounts WHERE id = OLD.sender_id AND status = 'active')
      OR NOT EXISTS(SELECT 1 FROM employee_accounts WHERE id = OLD.recipient_id AND status = 'active'))
BEGIN SELECT RAISE(ABORT, 'ASSET_TRADE_INACTIVE_ACCOUNT'); END;
