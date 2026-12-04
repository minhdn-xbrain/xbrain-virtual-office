CREATE TABLE multiplayer_entities (
  entity_id TEXT PRIMARY KEY,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);

CREATE TABLE multiplayer_blocks (
  block_id TEXT PRIMARY KEY,
  chunk_id TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);
CREATE INDEX multiplayer_blocks_chunk ON multiplayer_blocks (chunk_id);

CREATE TABLE multiplayer_chunks (
  chunk_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL
);

CREATE TABLE multiplayer_actions (
  player_id TEXT NOT NULL,
  action_key TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (player_id, action_key)
);
