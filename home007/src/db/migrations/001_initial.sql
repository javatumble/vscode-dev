CREATE TABLE IF NOT EXISTS migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE households (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE household_members (
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  PRIMARY KEY (household_id, user_id)
);

CREATE TABLE gardens (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  growing_zone TEXT,
  hemisphere TEXT NOT NULL DEFAULT 'north' CHECK (hemisphere IN ('north', 'south')),
  last_frost_date TEXT,
  first_frost_date TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE beds (
  id INTEGER PRIMARY KEY,
  garden_id INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  width_cm INTEGER NOT NULL CHECK (width_cm > 0),
  length_cm INTEGER NOT NULL CHECK (length_cm > 0),
  position_row INTEGER NOT NULL DEFAULT 1,
  position_column INTEGER NOT NULL DEFAULT 1,
  notes TEXT
);

CREATE TABLE crops (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  indoor_start_min_weeks INTEGER,
  indoor_start_max_weeks INTEGER,
  transplant_min_weeks INTEGER,
  transplant_max_weeks INTEGER,
  direct_sow_start_weeks INTEGER,
  direct_sow_end_weeks INTEGER,
  maturity_days INTEGER,
  spacing_cm INTEGER,
  yield_unit TEXT NOT NULL DEFAULT 'kg',
  default_yield_per_plant REAL
);

CREATE TABLE varieties (
  id INTEGER PRIMARY KEY,
  crop_id INTEGER NOT NULL REFERENCES crops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  maturity_days INTEGER,
  spacing_cm INTEGER,
  notes TEXT,
  UNIQUE (crop_id, name)
);

CREATE TABLE seed_lots (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  variety_id INTEGER NOT NULL REFERENCES varieties(id) ON DELETE CASCADE,
  supplier TEXT,
  lot_code TEXT,
  packed_year INTEGER,
  quantity INTEGER,
  germination_percent REAL,
  notes TEXT
);

CREATE TABLE sowings (
  id INTEGER PRIMARY KEY,
  garden_id INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
  bed_id INTEGER REFERENCES beds(id) ON DELETE SET NULL,
  variety_id INTEGER NOT NULL REFERENCES varieties(id) ON DELETE RESTRICT,
  seed_lot_id INTEGER REFERENCES seed_lots(id) ON DELETE SET NULL,
  method TEXT NOT NULL CHECK (method IN ('indoor', 'direct')),
  planned_date TEXT NOT NULL,
  actual_date TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  succession_group TEXT,
  expected_maturity_date TEXT,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'sown', 'transplanted', 'finished')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE transplants (
  id INTEGER PRIMARY KEY,
  sowing_id INTEGER NOT NULL UNIQUE REFERENCES sowings(id) ON DELETE CASCADE,
  bed_id INTEGER NOT NULL REFERENCES beds(id) ON DELETE RESTRICT,
  planned_date TEXT,
  actual_date TEXT,
  quantity INTEGER CHECK (quantity > 0),
  spacing_cm INTEGER
);

CREATE TABLE care_tasks (
  id INTEGER PRIMARY KEY,
  garden_id INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
  sowing_id INTEGER REFERENCES sowings(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due_date TEXT NOT NULL,
  recurrence_days INTEGER CHECK (recurrence_days IS NULL OR recurrence_days > 0),
  completed_at TEXT,
  notes TEXT
);

CREATE TABLE harvests (
  id INTEGER PRIMARY KEY,
  sowing_id INTEGER NOT NULL REFERENCES sowings(id) ON DELETE CASCADE,
  harvested_at TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity >= 0),
  unit TEXT NOT NULL,
  notes TEXT
);

CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  garden_id INTEGER NOT NULL REFERENCES gardens(id) ON DELETE CASCADE,
  sowing_id INTEGER REFERENCES sowings(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  noted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX idx_members_user ON household_members(user_id);
CREATE INDEX idx_gardens_household ON gardens(household_id);
CREATE INDEX idx_beds_garden ON beds(garden_id);
CREATE INDEX idx_seed_lots_household ON seed_lots(household_id);
CREATE INDEX idx_sowings_garden_date ON sowings(garden_id, planned_date);
CREATE INDEX idx_sowings_bed ON sowings(bed_id);
CREATE INDEX idx_tasks_garden_due ON care_tasks(garden_id, due_date);
CREATE INDEX idx_harvests_sowing_date ON harvests(sowing_id, harvested_at);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);