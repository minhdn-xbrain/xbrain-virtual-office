CREATE TABLE secret_santa_campaigns (
  campaign_id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  phase TEXT NOT NULL CHECK (phase IN ('enrollment', 'assigned', 'completed', 'cancelled')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  enrollment_deadline INTEGER NOT NULL,
  state_json TEXT NOT NULL CHECK (json_valid(state_json))
);

CREATE TABLE secret_santa_gifts (
  gift_id TEXT PRIMARY KEY NOT NULL REFERENCES asset_gifts(gift_id),
  campaign_id TEXT NOT NULL REFERENCES secret_santa_campaigns(campaign_id),
  sender_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  CHECK (sender_id <> recipient_id),
  UNIQUE (campaign_id, sender_id),
  UNIQUE (campaign_id, recipient_id)
);
