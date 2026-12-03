CREATE TABLE wallets (
  player_id TEXT PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  balance INTEGER NOT NULL CHECK (balance >= 0)
);
CREATE TABLE transactions (
  player_id TEXT NOT NULL REFERENCES wallets(player_id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  PRIMARY KEY (player_id, idempotency_key)
);
CREATE INDEX transactions_recent ON transactions(player_id, created_at DESC);

CREATE TABLE command_idempotency (
  player_id TEXT NOT NULL REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, idempotency_key)
);
