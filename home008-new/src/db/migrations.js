const migrations = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS households (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, timezone TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS household_memberships (
    household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('owner','caregiver','viewer')),
    PRIMARY KEY (household_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS pets (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name TEXT NOT NULL, species TEXT NOT NULL, breed TEXT, birth_date TEXT, archived_at TEXT
  );
  CREATE TABLE IF NOT EXISTS caregivers (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name TEXT NOT NULL, phone TEXT, relationship TEXT
  );
  CREATE TABLE IF NOT EXISTS medications (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    name TEXT NOT NULL, strength TEXT, instructions TEXT
  );
  CREATE TABLE IF NOT EXISTS prescriptions (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    pet_id INTEGER NOT NULL REFERENCES pets(id), medication_id INTEGER NOT NULL REFERENCES medications(id),
    dosage TEXT NOT NULL, schedule_json TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT,
    timezone TEXT NOT NULL, replaced_by_id INTEGER REFERENCES prescriptions(id), created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS scheduled_doses (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    prescription_id INTEGER NOT NULL REFERENCES prescriptions(id), scheduled_for TEXT NOT NULL,
    UNIQUE(prescription_id, scheduled_for)
  );
  CREATE TABLE IF NOT EXISTS dose_administration_events (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    scheduled_dose_id INTEGER REFERENCES scheduled_doses(id), prescription_id INTEGER NOT NULL REFERENCES prescriptions(id),
    event_type TEXT NOT NULL CHECK(event_type IN ('completed','skipped')),
    occurred_at TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id), request_id TEXT NOT NULL,
    notes TEXT, UNIQUE(household_id, request_id)
  );
  CREATE TRIGGER IF NOT EXISTS dose_events_no_update BEFORE UPDATE ON dose_administration_events
    BEGIN SELECT RAISE(ABORT, 'administration events are append-only'); END;
  CREATE TRIGGER IF NOT EXISTS dose_events_no_delete BEFORE DELETE ON dose_administration_events
    BEGIN SELECT RAISE(ABORT, 'administration events are append-only'); END;
  CREATE TABLE IF NOT EXISTS feeding_records (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    pet_id INTEGER NOT NULL REFERENCES pets(id), fed_at TEXT NOT NULL, food TEXT NOT NULL, amount TEXT, user_id INTEGER REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS symptoms (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    pet_id INTEGER NOT NULL REFERENCES pets(id), observed_at TEXT NOT NULL, description TEXT NOT NULL, severity TEXT
  );
  CREATE TABLE IF NOT EXISTS weight_records (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    pet_id INTEGER NOT NULL REFERENCES pets(id), measured_at TEXT NOT NULL, weight REAL NOT NULL, unit TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS vaccinations (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    pet_id INTEGER NOT NULL REFERENCES pets(id), name TEXT NOT NULL, administered_on TEXT NOT NULL, due_on TEXT, provider TEXT
  );
  CREATE TABLE IF NOT EXISTS veterinary_appointments (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    pet_id INTEGER NOT NULL REFERENCES pets(id), starts_at TEXT NOT NULL, clinic TEXT NOT NULL, reason TEXT, status TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY, household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
    pet_id INTEGER REFERENCES pets(id), body TEXT NOT NULL, created_at TEXT NOT NULL, user_id INTEGER REFERENCES users(id)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    id_hash TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    household_id INTEGER REFERENCES households(id) ON DELETE CASCADE,
    csrf_secret TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit_events (
    id INTEGER PRIMARY KEY, household_id INTEGER REFERENCES households(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, action TEXT NOT NULL,
    resource_type TEXT, resource_id TEXT, occurred_at TEXT NOT NULL, details_json TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_pets_household ON pets(household_id);
  CREATE INDEX IF NOT EXISTS idx_prescriptions_household_pet ON prescriptions(household_id, pet_id);
  CREATE INDEX IF NOT EXISTS idx_doses_household_time ON scheduled_doses(household_id, scheduled_for);
  CREATE INDEX IF NOT EXISTS idx_events_household_prescription ON dose_administration_events(household_id, prescription_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
  CREATE INDEX IF NOT EXISTS idx_feedings_household_pet ON feeding_records(household_id, pet_id);
  CREATE INDEX IF NOT EXISTS idx_symptoms_household_pet ON symptoms(household_id, pet_id);
  CREATE INDEX IF NOT EXISTS idx_weights_household_pet ON weight_records(household_id, pet_id);
  CREATE INDEX IF NOT EXISTS idx_vaccinations_household_pet ON vaccinations(household_id, pet_id);
  CREATE INDEX IF NOT EXISTS idx_appointments_household_pet ON veterinary_appointments(household_id, pet_id);
  CREATE INDEX IF NOT EXISTS idx_notes_household_pet ON notes(household_id, pet_id);`,
];

function migrate(db, now = () => new Date()) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const applied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  );
  const record = db.prepare(
    "INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)",
  );
  db.transaction(() =>
    migrations.forEach((sql, index) => {
      const version = index + 1;
      if (!applied.get(version)) {
        db.exec(sql);
        record.run(version, now().toISOString());
      }
    }),
  )();
}

module.exports = { migrate };
