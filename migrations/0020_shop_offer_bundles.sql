ALTER TABLE shop_offers ADD COLUMN bundle_json TEXT
  CHECK (bundle_json IS NULL OR (json_valid(bundle_json) AND json_type(bundle_json) = 'array'
    AND json_array_length(bundle_json) BETWEEN 2 AND 8));
