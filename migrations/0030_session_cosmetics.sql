ALTER TABLE auth_sessions ADD COLUMN has_glasses INTEGER CHECK (has_glasses IN (0, 1));
ALTER TABLE auth_sessions ADD COLUMN has_headphones INTEGER CHECK (has_headphones IN (0, 1));
