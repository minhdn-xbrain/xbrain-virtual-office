ALTER TABLE command_idempotency ADD COLUMN result_json TEXT CHECK (result_json IS NULL OR json_valid(result_json));
ALTER TABLE command_idempotency ADD COLUMN fingerprint_version INTEGER NOT NULL DEFAULT 1;

CREATE TABLE command_entitlements (
  player_id TEXT NOT NULL REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  business_key TEXT NOT NULL,
  command_id TEXT NOT NULL,
  consumed_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, business_key),
  FOREIGN KEY (player_id, command_id) REFERENCES command_idempotency(player_id, idempotency_key) ON DELETE CASCADE
);

CREATE INDEX transactions_community_claim ON transactions(player_id, created_at DESC)
WHERE json_extract(payload, '$.source') = 'community_goal';

CREATE TABLE minigame_sessions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES employee_accounts(id) ON DELETE CASCADE,
  authority_id TEXT NOT NULL,
  start_key TEXT NOT NULL,
  game_id TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  sequence INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  UNIQUE (player_id, start_key)
);
CREATE INDEX minigame_sessions_recent ON minigame_sessions(player_id, started_at);
CREATE INDEX minigame_sessions_expiry ON minigame_sessions(expires_at);

CREATE TRIGGER minigame_start_rate BEFORE INSERT ON minigame_sessions
WHEN (SELECT count(*) FROM minigame_sessions WHERE player_id = NEW.player_id
  AND started_at > NEW.started_at - 60000) >= 12
BEGIN
  SELECT RAISE(ABORT, 'MINIGAME_START_RATE');
END;
