CREATE TABLE inventory (
  player_id TEXT PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  items_json TEXT NOT NULL CHECK (json_valid(items_json))
);
CREATE TABLE pet_loadouts (
  player_id TEXT PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  loadout_json TEXT NOT NULL CHECK (json_valid(loadout_json))
);
