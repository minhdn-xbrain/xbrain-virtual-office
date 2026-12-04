ALTER TABLE asset_gift_lines ADD COLUMN asset_snapshot TEXT
  CHECK (asset_snapshot IS NULL OR (quantity = 1 AND unit_price = 0 AND json_valid(asset_snapshot)
    AND json_extract(asset_snapshot, '$.itemId') = item_id AND json_extract(asset_snapshot, '$.kind') = 'instance'));
ALTER TABLE asset_trade_requested_lines ADD COLUMN asset_selection TEXT
  CHECK (asset_selection IS NULL OR (quantity = 1 AND json_valid(asset_selection)
    AND json_type(asset_selection, '$.assetId') = 'text' AND json_type(asset_selection, '$.expectedLevel') = 'integer'));
ALTER TABLE marketplace_listings ADD COLUMN asset_snapshot TEXT
  CHECK (asset_snapshot IS NULL OR (quantity = 1 AND json_valid(asset_snapshot)
    AND json_extract(asset_snapshot, '$.itemId') = item_id AND json_extract(asset_snapshot, '$.kind') = 'instance'));
