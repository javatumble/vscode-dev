CREATE TABLE IF NOT EXISTS migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS homes (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS home_members (
  home_id INTEGER NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (home_id, user_id)
);

CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY,
  home_id INTEGER NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  manufacturer TEXT,
  model TEXT,
  serial_number TEXT,
  installed_on TEXT,
  warranty_expires_on TEXT,
  service_provider TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  notes TEXT,
  recurrence_value INTEGER NOT NULL CHECK (recurrence_value > 0),
  recurrence_unit TEXT NOT NULL CHECK (recurrence_unit IN ('days', 'months', 'years')),
  last_completed_on TEXT,
  next_due_on TEXT NOT NULL,
  estimated_cost_cents INTEGER CHECK (estimated_cost_cents IS NULL OR estimated_cost_cents >= 0),
  service_provider TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_completions (
  id INTEGER PRIMARY KEY,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  completed_on TEXT NOT NULL,
  notes TEXT,
  cost_cents INTEGER CHECK (cost_cents IS NULL OR cost_cents >= 0),
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  document_type TEXT NOT NULL,
  reference_url TEXT,
  issued_on TEXT,
  expires_on TEXT,
  notes TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_home_members_user ON home_members(user_id, home_id);
CREATE INDEX IF NOT EXISTS idx_assets_home ON assets(home_id, id);
CREATE INDEX IF NOT EXISTS idx_tasks_asset ON tasks(asset_id, id);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(next_due_on, id);
CREATE INDEX IF NOT EXISTS idx_completions_task ON task_completions(task_id, completed_on DESC);
CREATE INDEX IF NOT EXISTS idx_documents_asset ON documents(asset_id, id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);