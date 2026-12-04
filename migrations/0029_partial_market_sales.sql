ALTER TABLE marketplace_listings ADD COLUMN partial_terms TEXT CHECK (
  partial_terms IS NULL OR (
    json_valid(partial_terms) AND asset_snapshot IS NULL
    AND json_type(partial_terms, '$.originalQuantity') = 'integer'
    AND json_extract(partial_terms, '$.originalQuantity') BETWEEN 2 AND 20
    AND json_extract(partial_terms, '$.originalQuantity') >= quantity
    AND json_type(partial_terms, '$.originalPrice') = 'integer'
    AND json_extract(partial_terms, '$.originalPrice') BETWEEN price AND 100000
    AND price >= quantity
    AND json_type(partial_terms, '$.revision') = 'integer'
    AND json_extract(partial_terms, '$.revision') > 0
  )
);

CREATE TRIGGER marketplace_partial_sale_active_seller
BEFORE UPDATE OF quantity, price ON marketplace_listings
WHEN NEW.status = 'open' AND (
  OLD.status <> 'open' OR OLD.partial_terms IS NULL OR NEW.partial_terms IS NULL
  OR NEW.quantity >= OLD.quantity OR NEW.price >= OLD.price
  OR json_extract(NEW.partial_terms, '$.revision') <> json_extract(OLD.partial_terms, '$.revision') + 1
  OR json_extract(NEW.partial_terms, '$.originalQuantity') <> json_extract(OLD.partial_terms, '$.originalQuantity')
  OR json_extract(NEW.partial_terms, '$.originalPrice') <> json_extract(OLD.partial_terms, '$.originalPrice')
  OR NOT EXISTS (SELECT 1 FROM employee_accounts WHERE id = OLD.seller_id AND status = 'active')
)
BEGIN SELECT RAISE(ABORT, 'MARKET_INACTIVE_SELLER_OR_INVALID_PARTIAL_SALE'); END;
