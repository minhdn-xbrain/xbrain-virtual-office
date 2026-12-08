-- Additive, data-safe Phase 1 migration: finite ZoneInstance registry, placeable WorldObjects,
-- asset holds for atomic inventory/world consistency, and zone_instance_id scoping on existing multiplayer tables.

CREATE TABLE world_zones (
  zone_instance_id TEXT PRIMARY KEY,
  definition_id TEXT NOT NULL,
  name_vi TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  config_json TEXT NOT NULL CHECK (json_valid(config_json)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO world_zones (
  zone_instance_id,
  definition_id,
  name_vi,
  revision,
  config_json,
  created_at,
  updated_at
) VALUES (
  'zone:office-main',
  'office-hq-template',
  'Văn phòng XBrain',
  0,
  '{"visibility":"public","allowGuests":true,"buildRequiresEmployee":true,"adminBypassOwnership":true}',
  0,
  0
);

CREATE TABLE world_objects (
  object_id TEXT PRIMARY KEY,
  zone_instance_id TEXT NOT NULL DEFAULT 'zone:office-main',
  definition_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX world_objects_zone ON world_objects (zone_instance_id);
CREATE INDEX world_objects_owner ON world_objects (owner_id);

CREATE TABLE world_object_asset_holds (
  object_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  FOREIGN KEY (object_id) REFERENCES world_objects(object_id) ON DELETE CASCADE
);

-- Additive backfill of existing multiplayer tables into the default finite office zone.
ALTER TABLE multiplayer_entities ADD COLUMN zone_instance_id TEXT NOT NULL DEFAULT 'zone:office-main';
ALTER TABLE multiplayer_blocks ADD COLUMN zone_instance_id TEXT NOT NULL DEFAULT 'zone:office-main';
ALTER TABLE multiplayer_chunks ADD COLUMN zone_instance_id TEXT NOT NULL DEFAULT 'zone:office-main';
ALTER TABLE multiplayer_actions ADD COLUMN zone_instance_id TEXT NOT NULL DEFAULT 'zone:office-main';
ALTER TABLE multiplayer_actions ADD COLUMN result_json TEXT;

CREATE INDEX multiplayer_entities_zone ON multiplayer_entities (zone_instance_id);
CREATE INDEX multiplayer_blocks_zone ON multiplayer_blocks (zone_instance_id);
CREATE INDEX multiplayer_chunks_zone ON multiplayer_chunks (zone_instance_id);
