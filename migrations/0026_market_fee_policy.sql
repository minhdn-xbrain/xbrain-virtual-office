ALTER TABLE marketplace_listings ADD COLUMN fee_percent INTEGER NOT NULL DEFAULT 5
  CHECK (typeof(fee_percent) = 'integer' AND fee_percent BETWEEN 0 AND 15);
