CREATE TABLE office_world (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  state_json TEXT NOT NULL CHECK (json_valid(state_json)),
  updated_at INTEGER NOT NULL
);
CREATE TABLE leaderboards (
  world_id INTEGER PRIMARY KEY REFERENCES office_world(id),
  state_json TEXT NOT NULL CHECK (json_valid(state_json))
);

-- A stale revision must abort the entire D1 batch, including any associated ledger writes.
CREATE TRIGGER office_world_revision BEFORE UPDATE ON office_world
WHEN NEW.revision <> OLD.revision + 1
BEGIN
  SELECT RAISE(ABORT, 'OFFICE_REVISION_CONFLICT');
END;
