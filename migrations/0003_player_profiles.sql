CREATE TABLE player_profiles (
  player_id TEXT PRIMARY KEY REFERENCES employee_accounts(id) ON DELETE CASCADE,
  core_json TEXT NOT NULL CHECK (json_valid(core_json)),
  updated_at INTEGER NOT NULL
);
CREATE TABLE achievements (
  player_id TEXT PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  state_json TEXT NOT NULL CHECK (json_valid(state_json))
);
CREATE TABLE quests (
  player_id TEXT PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  state_json TEXT NOT NULL CHECK (json_valid(state_json))
);
