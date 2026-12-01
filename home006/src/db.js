const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

function openDatabase(
  filename = process.env.DATABASE_PATH ||
    path.join(process.cwd(), "data", "household.db"),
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
  const migrationDir = path.join(process.cwd(), "migrations");
  db.exec(
    "CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  );
  const applied = db.prepare("SELECT 1 FROM migrations WHERE name = ?");
  const record = db.prepare("INSERT INTO migrations (name) VALUES (?)");
  const apply = db.transaction((name, sql) => {
    db.exec(sql);
    record.run(name);
  });
  for (const name of fs
    .readdirSync(migrationDir)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    if (!applied.get(name))
      apply(name, fs.readFileSync(path.join(migrationDir, name), "utf8"));
  }
}

module.exports = { openDatabase, migrate };
