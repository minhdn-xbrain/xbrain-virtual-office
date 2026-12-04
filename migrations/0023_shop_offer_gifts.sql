ALTER TABLE asset_gifts ADD COLUMN source_offer_id TEXT REFERENCES shop_offers(offer_id);
ALTER TABLE asset_gifts ADD COLUMN source_offer_revision INTEGER CHECK (source_offer_revision IS NULL OR source_offer_revision > 0);
ALTER TABLE asset_gifts ADD COLUMN source_offer_units INTEGER CHECK (source_offer_units IS NULL OR source_offer_units BETWEEN 1 AND 20);
CREATE TRIGGER offer_gift_reference_insert BEFORE INSERT ON asset_gifts
  WHEN (NEW.source_offer_id IS NULL) <> (NEW.source_offer_revision IS NULL)
    OR (NEW.source_offer_id IS NULL) <> (NEW.source_offer_units IS NULL)
    OR (NEW.source_offer_id IS NOT NULL AND (NEW.source <> 'shop' OR NEW.campaign_id IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'INVALID_OFFER_GIFT_REFERENCE'); END;

ALTER TABLE asset_gift_lines ADD COLUMN purchased_snapshot TEXT
  CHECK (purchased_snapshot IS NULL OR (quantity = 1 AND asset_snapshot IS NULL AND json_valid(purchased_snapshot)
    AND json_extract(purchased_snapshot, '$.itemId') = item_id AND json_extract(purchased_snapshot, '$.kind') = 'instance'));
