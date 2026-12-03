-- Each layout row also records the authoritative desk owner.
CREATE TABLE desk_layouts (
  desk_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES employee_accounts(id),
  payload TEXT NOT NULL CHECK (json_valid(payload))
);
CREATE UNIQUE INDEX desk_layouts_owner ON desk_layouts(owner_id);
