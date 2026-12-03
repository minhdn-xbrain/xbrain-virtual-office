CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY,
  employee_id TEXT REFERENCES employee_accounts(id) ON DELETE CASCADE,
  guest_json TEXT CHECK (guest_json IS NULL OR json_valid(guest_json)),
  avatar_preset_id TEXT NOT NULL,
  clothing_color_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  CHECK ((employee_id IS NULL) <> (guest_json IS NULL))
);
CREATE INDEX auth_sessions_by_expiry ON auth_sessions(expires_at);

CREATE TABLE auth_rate_limits (
  key TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
CREATE INDEX auth_rate_limits_by_expiry ON auth_rate_limits(expires_at);
