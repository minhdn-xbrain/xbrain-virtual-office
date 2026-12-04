-- Versioned definitions used for the ownership migration. Unknown legacy items are kept.
CREATE TABLE item_definition_versions (
  item_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  ownership_kind TEXT NOT NULL CHECK (ownership_kind IN ('stack','instance','entitlement')),
  PRIMARY KEY (item_id, version)
);
INSERT INTO item_definition_versions (item_id, version, ownership_kind) VALUES
  ('decor-cactus-mini', 1, 'instance'),
  ('decor-cactus-pink', 1, 'instance'),
  ('decor-bonsai-zen', 1, 'instance'),
  ('decor-bonsai-maple', 1, 'instance'),
  ('decor-monstera-mini', 1, 'instance'),
  ('decor-lamp-warm-led', 1, 'instance'),
  ('decor-lamp-nordic-white', 1, 'instance'),
  ('decor-lamp-retro-amber', 1, 'instance'),
  ('decor-lamp-retro-sage', 1, 'instance'),
  ('decor-robot-blue', 1, 'instance'),
  ('decor-robot-gold', 1, 'instance'),
  ('decor-lucky-cat', 1, 'instance'),
  ('decor-cat-calico', 1, 'instance'),
  ('decor-mug-terracotta', 1, 'instance'),
  ('decor-mug-matcha', 1, 'instance'),
  ('decor-books-dev', 1, 'instance'),
  ('decor-books-design', 1, 'instance'),
  ('decor-photo-sunset', 1, 'instance'),
  ('decor-mini-speaker', 1, 'instance'),
  ('decor-desk-globe', 1, 'instance'),
  ('pet-corgi-gold', 1, 'instance'),
  ('pet-cat-tabby', 1, 'instance'),
  ('pet-shiba-red', 1, 'instance'),
  ('pet-duck-plush', 1, 'instance'),
  ('pet-cat-calico', 1, 'instance'),
  ('acc-red-bow', 1, 'instance'),
  ('acc-sunglasses', 1, 'instance'),
  ('acc-party-hat', 1, 'instance'),
  ('acc-blue-scarf', 1, 'instance'),
  ('acc-gold-bell', 1, 'instance'),
  ('style-shirt-emerald', 1, 'entitlement'),
  ('style-shirt-crimson', 1, 'entitlement'),
  ('style-shirt-indigo', 1, 'entitlement'),
  ('style-shirt-ochre', 1, 'entitlement'),
  ('style-shirt-charcoal', 1, 'entitlement'),
  ('style-headset-pro', 1, 'entitlement'),
  ('style-glasses-titan', 1, 'entitlement'),
  ('gift-iced-milk-coffee', 1, 'stack'),
  ('gift-milk-tea', 1, 'stack'),
  ('gift-mini-cake', 1, 'stack'),
  ('gift-sunflower', 1, 'stack'),
  ('gift-mooncake-box', 1, 'stack'),
  ('gift-matcha-latte', 1, 'stack'),
  ('seasonal-tet-lantern', 1, 'instance'),
  ('seasonal-tet-peach', 1, 'instance'),
  ('seasonal-tet-apricot', 1, 'instance'),
  ('seasonal-xmas-tree', 1, 'instance'),
  ('seasonal-xmas-gift', 1, 'instance'),
  ('seasonal-bday-banner', 1, 'instance'),
  ('seasonal-bday-lantern', 1, 'instance');

CREATE TABLE inventory_assets (
  asset_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('stack','instance','entitlement','legacy')),
  quantity INTEGER NOT NULL CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 1 AND 9007199254740991),
  acquired_at INTEGER NOT NULL CHECK (acquired_at >= 0),
  source TEXT NOT NULL CHECK (source IN ('legacy','starter','shop','craft','gift','market','trade','refund','pickup','recycle','admin','other')),
  definition_version INTEGER NOT NULL CHECK (definition_version >= 0),
  enhancement INTEGER NOT NULL DEFAULT 0 CHECK (enhancement BETWEEN 0 AND 100),
  CHECK (kind != 'instance' OR quantity = 1)
);
CREATE INDEX inventory_assets_by_owner ON inventory_assets(owner_id, item_id);
CREATE TABLE inventory_legacy_archive (
  owner_id TEXT PRIMARY KEY,
  items_json TEXT NOT NULL CHECK (json_valid(items_json))
);
INSERT INTO inventory_legacy_archive (owner_id, items_json) SELECT player_id, items_json FROM inventory;

WITH RECURSIVE
  raw(owner_id, ordinal, item_id, quantity, acquired_at) AS (
    SELECT i.player_id, CAST(j.key AS INTEGER),
      json_extract(j.value, '$.itemId'), json_extract(j.value, '$.quantity'),
      json_extract(j.value, '$.acquiredAt')
    FROM inventory i, json_each(i.items_json) j
    WHERE json_type(i.items_json) = 'array' AND j.type = 'object'
  ),
  stocks(owner_id, ordinal, item_id, quantity, acquired_at, kind, def_version) AS (
    SELECT r.owner_id, r.ordinal, r.item_id, r.quantity,
      CASE WHEN typeof(r.acquired_at) IN ('integer','real') THEN MAX(0, CAST(r.acquired_at AS INTEGER)) ELSE 0 END,
      CASE WHEN d.ownership_kind = 'instance' AND r.quantity > 1000 THEN 'legacy' ELSE COALESCE(d.ownership_kind, 'legacy') END,
      COALESCE(d.version, 0)
    FROM raw r LEFT JOIN item_definition_versions d ON d.item_id = r.item_id AND d.version = 1
    WHERE typeof(r.item_id) = 'text' AND length(r.item_id) > 0
      AND typeof(r.quantity) = 'integer' AND r.quantity BETWEEN 1 AND 9007199254740991
  ),
  expanded(owner_id, ordinal, item_id, quantity, acquired_at, kind, def_version, serial) AS (
    SELECT owner_id, ordinal, item_id, quantity, acquired_at, kind, def_version, 0 FROM stocks
    UNION ALL
    SELECT owner_id, ordinal, item_id, quantity, acquired_at, kind, def_version, serial + 1 FROM expanded
    WHERE kind = 'instance' AND serial + 1 < quantity
  )
INSERT INTO inventory_assets (asset_id, owner_id, item_id, kind, quantity, acquired_at, source, definition_version, enhancement)
  SELECT json_array('legacy', owner_id, ordinal, serial), owner_id, item_id, kind,
    CASE kind WHEN 'instance' THEN 1 ELSE quantity END, acquired_at, 'legacy', def_version, 0
  FROM expanded ORDER BY owner_id, ordinal, serial;

CREATE TABLE multiplayer_asset_holds (
  entity_id TEXT PRIMARY KEY REFERENCES multiplayer_entities(entity_id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES player_profiles(player_id) ON DELETE RESTRICT,
  asset_id TEXT NOT NULL UNIQUE,
  payload TEXT NOT NULL CHECK (json_valid(payload))
);
