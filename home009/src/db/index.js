const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

function openDatabase(
  filename = process.env.DATABASE_PATH ||
    path.join(process.cwd(), "data", "renovation.db"),
) {
  if (filename !== ":memory:")
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  return db;
}

function migrate(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  );
  const migrationDir = path.join(__dirname, "migrations");
  const applied = db.prepare(
    "SELECT 1 FROM schema_migrations WHERE version = ?",
  );
  const record = db.prepare(
    "INSERT INTO schema_migrations (version) VALUES (?)",
  );
  for (const filename of fs
    .readdirSync(migrationDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    if (applied.get(filename)) continue;
    const sql = fs.readFileSync(path.join(migrationDir, filename), "utf8");
    db.transaction(() => {
      db.exec(sql);
      record.run(filename);
    })();
  }
}

module.exports = { openDatabase, migrate };
