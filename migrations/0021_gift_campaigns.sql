ALTER TABLE asset_gifts ADD COLUMN campaign_id TEXT
  CHECK (campaign_id IS NULL OR (length(campaign_id) BETWEEN 3 AND 40 AND source = 'shop' AND total_paid = 0));
CREATE UNIQUE INDEX gift_campaign_recipient ON asset_gifts(campaign_id, recipient_id) WHERE campaign_id IS NOT NULL;
