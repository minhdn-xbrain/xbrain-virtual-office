ALTER TABLE asset_gifts ADD COLUMN recognition TEXT CHECK (recognition IS NULL OR
  recognition IN ('appreciation','teamwork','innovation','achievement','birthday','anniversary','mentorship','project_launch','celebration'));
ALTER TABLE asset_gifts ADD COLUMN thanked_at INTEGER CHECK
  (thanked_at IS NULL OR (status = 'claimed' AND settled_at IS NOT NULL AND thanked_at >= settled_at));
CREATE TRIGGER gift_thanks_once BEFORE UPDATE OF thanked_at ON asset_gifts
  WHEN OLD.thanked_at IS NOT NULL OR NEW.thanked_at IS NULL
BEGIN SELECT RAISE(ABORT, 'GIFT_THANKS_ALREADY_SENT'); END;
