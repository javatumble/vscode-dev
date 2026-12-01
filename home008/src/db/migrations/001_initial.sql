PRAGMA foreign_keys = ON;

CREATE TABLE households (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE caregivers (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner', 'caregiver', 'viewer')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE pets (
  id INTEGER PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  species TEXT NOT NULL,
  breed TEXT,
  birth_date TEXT,
  allergies TEXT,
  veterinary_contact TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE medications (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  dosage TEXT NOT NULL,
  instructions TEXT,
  as_needed INTEGER NOT NULL DEFAULT 0 CHECK (as_needed IN (0, 1)),
  prescribed_by TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE medication_schedules (
  id INTEGER PRIMARY KEY,
  medication_id INTEGER NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
  effective_from TEXT NOT NULL,
  effective_to TEXT,
  times_json TEXT NOT NULL,
  timezone TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  replaced_by_id INTEGER REFERENCES medication_schedules(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE scheduled_doses (
  id INTEGER PRIMARY KEY,
  schedule_id INTEGER NOT NULL REFERENCES medication_schedules(id) ON DELETE CASCADE,
  scheduled_for TEXT NOT NULL,
  local_date TEXT NOT NULL,
  UNIQUE(schedule_id, scheduled_for)
);

CREATE TABLE dose_events (
  id INTEGER PRIMARY KEY,
  scheduled_dose_id INTEGER REFERENCES scheduled_doses(id) ON DELETE SET NULL,
  medication_id INTEGER NOT NULL REFERENCES medications(id) ON DELETE CASCADE,
  caregiver_id INTEGER NOT NULL REFERENCES caregivers(id),
  event_type TEXT NOT NULL CHECK (event_type IN ('given', 'skipped')),
  occurred_at TEXT NOT NULL,
  note TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE feedings (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  caregiver_id INTEGER NOT NULL REFERENCES caregivers(id),
  occurred_at TEXT NOT NULL,
  food TEXT NOT NULL,
  amount TEXT,
  note TEXT
);

CREATE TABLE symptoms (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  caregiver_id INTEGER NOT NULL REFERENCES caregivers(id),
  occurred_at TEXT NOT NULL,
  symptom TEXT NOT NULL,
  severity INTEGER NOT NULL CHECK (severity BETWEEN 1 AND 5),
  note TEXT
);

CREATE TABLE weights (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  caregiver_id INTEGER NOT NULL REFERENCES caregivers(id),
  measured_at TEXT NOT NULL,
  weight REAL NOT NULL CHECK (weight > 0),
  unit TEXT NOT NULL CHECK (unit IN ('lb', 'kg'))
);

CREATE TABLE vaccinations (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  administered_on TEXT NOT NULL,
  due_on TEXT,
  provider TEXT,
  lot_number TEXT
);

CREATE TABLE appointments (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  starts_at TEXT NOT NULL,
  clinic TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  note TEXT
);

CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  pet_id INTEGER NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
  caregiver_id INTEGER NOT NULL REFERENCES caregivers(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX idx_caregivers_household ON caregivers(household_id);
CREATE INDEX idx_pets_household ON pets(household_id, active);
CREATE INDEX idx_medications_pet ON medications(pet_id);
CREATE INDEX idx_schedules_medication_dates ON medication_schedules(medication_id, effective_from, effective_to);
CREATE INDEX idx_scheduled_doses_date ON scheduled_doses(local_date, scheduled_for);
CREATE INDEX idx_dose_events_medication_time ON dose_events(medication_id, occurred_at);
CREATE INDEX idx_feedings_pet_time ON feedings(pet_id, occurred_at);
CREATE INDEX idx_symptoms_pet_time ON symptoms(pet_id, occurred_at);
CREATE INDEX idx_weights_pet_time ON weights(pet_id, measured_at);
CREATE INDEX idx_appointments_pet_time ON appointments(pet_id, starts_at);
CREATE INDEX idx_sessions_expiry ON sessions(expires_at);
