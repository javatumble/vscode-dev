const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const config = require("../config");

function openDatabase(filename = config.databasePath) {
  if (filename !== ":memory:")
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  return db;
}

function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const migrationsDir = path.resolve(__dirname, "../../migrations");
  const applied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE filename = ?",
  );
  const record = db.prepare(
    "INSERT INTO schema_migrations (filename) VALUES (?)",
  );
  const apply = db.transaction((filename) => {
    db.exec(fs.readFileSync(path.join(migrationsDir, filename), "utf8"));
    record.run(filename);
  });
  for (const filename of fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    if (!applied.get(filename)) apply(filename);
  }
}

function audit(db, event) {
  db.prepare(
    `INSERT INTO audit_events
    (household_id, user_id, action, entity_type, entity_id, details_json, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    event.householdId || null,
    event.userId || null,
    event.action,
    event.entityType || null,
    event.entityId || null,
    JSON.stringify(event.details || {}),
    event.ip || null,
  );
}

module.exports = { openDatabase, migrate, audit };
