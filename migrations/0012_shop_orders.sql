-- New receipts reference the ledger; existing purchases are not retroactively reconstructed.
CREATE TABLE shop_orders (
  player_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  created_at INTEGER NOT NULL CHECK (typeof(created_at) = 'integer' AND created_at >= 0),
  total INTEGER NOT NULL CHECK (typeof(total) = 'integer' AND total BETWEEN 0 AND 9007199254740991),
  PRIMARY KEY (player_id, order_id),
  FOREIGN KEY (player_id, order_id) REFERENCES transactions(player_id, idempotency_key) ON DELETE CASCADE
);
CREATE INDEX shop_orders_recent ON shop_orders(player_id, created_at DESC);

CREATE TABLE shop_order_lines (
  player_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (typeof(position) = 'integer' AND position BETWEEN 0 AND 19),
  item_id TEXT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 20),
  unit_price INTEGER NOT NULL CHECK (typeof(unit_price) = 'integer' AND unit_price BETWEEN 0 AND 9007199254740991),
  PRIMARY KEY (player_id, order_id, position),
  UNIQUE (player_id, order_id, item_id),
  FOREIGN KEY (player_id, order_id) REFERENCES shop_orders(player_id, order_id) ON DELETE CASCADE
);
