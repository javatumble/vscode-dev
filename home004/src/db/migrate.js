const migration = `
  CREATE TABLE IF NOT EXISTS migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS households (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    currency TEXT NOT NULL DEFAULT 'USD',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS meters (
    id INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    utility TEXT NOT NULL CHECK (utility IN ('electricity', 'gas', 'water')),
    unit TEXT NOT NULL,
    rollover_value REAL CHECK (rollover_value IS NULL OR rollover_value > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS readings (
    id INTEGER PRIMARY KEY,
    meter_id INTEGER NOT NULL REFERENCES meters(id) ON DELETE CASCADE,
    value REAL NOT NULL CHECK (value >= 0),
    recorded_at TEXT NOT NULL,
    event_type TEXT NOT NULL DEFAULT 'normal' CHECK (event_type IN ('normal', 'rollover', 'replacement')),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (meter_id, recorded_at)
  );
  CREATE TABLE IF NOT EXISTS tariffs (
    id INTEGER PRIMARY KEY,
    meter_id INTEGER NOT NULL REFERENCES meters(id) ON DELETE CASCADE,
    rate REAL NOT NULL CHECK (rate >= 0),
    effective_at TEXT NOT NULL,
    UNIQUE (meter_id, effective_at)
  );
  CREATE TABLE IF NOT EXISTS anomaly_rules (
    meter_id INTEGER PRIMARY KEY REFERENCES meters(id) ON DELETE CASCADE,
    baseline_days INTEGER NOT NULL DEFAULT 14 CHECK (baseline_days BETWEEN 3 AND 365),
    spike_multiplier REAL NOT NULL DEFAULT 2 CHECK (spike_multiplier >= 1),
    minimum_usage REAL NOT NULL DEFAULT 0 CHECK (minimum_usage >= 0),
    leak_days INTEGER NOT NULL DEFAULT 3 CHECK (leak_days BETWEEN 2 AND 30)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_meters_household ON meters(household_id);
  CREATE INDEX IF NOT EXISTS idx_readings_meter_time ON readings(meter_id, recorded_at);
  CREATE INDEX IF NOT EXISTS idx_tariffs_meter_time ON tariffs(meter_id, effective_at);
  CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
`;

function migrate(database) {
  database.transaction(() => {
    database.exec(migration);
    database
      .prepare("INSERT OR IGNORE INTO migrations (version) VALUES (?)")
      .run(1);
  })();
}

module.exports = { migrate };

if (require.main === module) {
  const { openDatabase } = require("./database");
  const database = openDatabase();
  database.close();
  console.log("Database is up to date.");
}
