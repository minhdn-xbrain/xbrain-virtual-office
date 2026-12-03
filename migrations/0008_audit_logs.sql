CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);
CREATE INDEX audit_logs_recent ON audit_logs(created_at DESC);
