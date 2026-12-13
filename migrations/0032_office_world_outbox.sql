CREATE TABLE office_world_outbox (
  revision INTEGER PRIMARY KEY,
  events_json TEXT NOT NULL CHECK (json_valid(events_json))
);
