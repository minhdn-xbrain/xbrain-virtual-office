ALTER TABLE shop_offers ADD COLUMN rotation TEXT NOT NULL DEFAULT 'once'
  CHECK (rotation IN ('permanent','once','weekend','month-start'));
ALTER TABLE shop_offers ADD COLUMN event_id TEXT CHECK (event_id IS NULL OR event_id IN ('tet','christmas','birthday'));
