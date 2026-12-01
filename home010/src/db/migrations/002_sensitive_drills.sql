ALTER TABLE drills ADD COLUMN sensitive INTEGER NOT NULL DEFAULT 0 CHECK(sensitive IN (0, 1));
CREATE INDEX IF NOT EXISTS idx_drills_household_sensitive ON drills(household_id, sensitive);
