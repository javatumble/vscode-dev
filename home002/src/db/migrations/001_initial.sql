PRAGMA foreign_keys = ON;

CREATE TABLE households (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE household_members (
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  PRIMARY KEY (household_id, user_id)
);

CREATE TABLE storage_locations (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (household_id, name)
);

CREATE TABLE products (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Other',
  unit TEXT NOT NULL CHECK (unit IN ('g', 'kg', 'ml', 'l', 'item', 'pack', 'can', 'jar')),
  low_stock_milli INTEGER NOT NULL DEFAULT 0 CHECK (low_stock_milli >= 0),
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (household_id, name, unit)
);

CREATE TABLE inventory_batches (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  location_id INTEGER NOT NULL REFERENCES storage_locations(id) ON DELETE RESTRICT,
  quantity_milli INTEGER NOT NULL CHECK (quantity_milli >= 0),
  initial_quantity_milli INTEGER NOT NULL CHECK (initial_quantity_milli > 0),
  purchase_date TEXT,
  best_before_date TEXT,
  use_by_date TEXT,
  price_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (use_by_date IS NULL OR best_before_date IS NULL OR use_by_date >= best_before_date)
);

CREATE TABLE inventory_commands (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('restock', 'consume', 'discard', 'adjust')),
  note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (household_id, idempotency_key)
);

CREATE TABLE inventory_events (
  id INTEGER PRIMARY KEY,
  command_id INTEGER NOT NULL REFERENCES inventory_commands(id) ON DELETE RESTRICT,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE RESTRICT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  batch_id INTEGER NOT NULL REFERENCES inventory_batches(id) ON DELETE RESTRICT,
  quantity_delta_milli INTEGER NOT NULL CHECK (quantity_delta_milli != 0),
  waste_cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (waste_cost_cents >= 0),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_members_user ON household_members(user_id, household_id);
CREATE INDEX idx_locations_household ON storage_locations(household_id, name);
CREATE INDEX idx_products_household ON products(household_id, archived_at, name);
CREATE INDEX idx_batches_fefo ON inventory_batches(household_id, product_id, quantity_milli, use_by_date, best_before_date);
CREATE INDEX idx_batches_expiry ON inventory_batches(household_id, use_by_date, best_before_date, quantity_milli);
CREATE INDEX idx_events_household_date ON inventory_events(household_id, created_at);
CREATE INDEX idx_commands_household_date ON inventory_commands(household_id, created_at);

CREATE TRIGGER inventory_events_immutable_update
BEFORE UPDATE ON inventory_events BEGIN
  SELECT RAISE(ABORT, 'inventory events are immutable');
END;

CREATE TRIGGER inventory_events_immutable_delete
BEFORE DELETE ON inventory_events BEGIN
  SELECT RAISE(ABORT, 'inventory events are immutable');
END;

CREATE TRIGGER inventory_commands_immutable_update
BEFORE UPDATE ON inventory_commands BEGIN
  SELECT RAISE(ABORT, 'inventory commands are immutable');
END;

CREATE TRIGGER inventory_commands_immutable_delete
BEFORE DELETE ON inventory_commands BEGIN
  SELECT RAISE(ABORT, 'inventory commands are immutable');
END;