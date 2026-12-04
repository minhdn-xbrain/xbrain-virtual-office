CREATE TABLE private_profile_outbox (
  player_id TEXT NOT NULL REFERENCES employee_accounts(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 0),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, revision)
);
CREATE INDEX private_profile_outbox_delivery ON private_profile_outbox(created_at, revision);
