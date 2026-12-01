const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

function createDatabase(
  filename = process.env.DATABASE_PATH ||
    path.join(process.cwd(), "data", "chores.db"),
) {
  if (filename !== ":memory:")
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  return db;
}

function migrate(db) {
  const directory = path.join(process.cwd(), "migrations");
  const migrations = fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  );
  const applied = db.prepare("SELECT 1 FROM schema_migrations WHERE name = ?");
  const record = db.prepare("INSERT INTO schema_migrations (name) VALUES (?)");
  for (const name of migrations) {
    if (applied.get(name)) continue;
    db.transaction(() => {
      db.exec(fs.readFileSync(path.join(directory, name), "utf8"));
      record.run(name);
    })();
  }
}

module.exports = { createDatabase, migrate };
