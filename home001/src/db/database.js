const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function openDatabase(filename) {
  if (filename !== ":memory:") {
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  }
  const database = new DatabaseSync(filename);
  database.exec(
    "PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;",
  );
  return database;
}

function migrate(database) {
  database.exec(
    "CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const directory = path.join(__dirname, "migrations");
  const applied = database.prepare("SELECT 1 FROM migrations WHERE name = ?");
  const record = database.prepare(
    "INSERT INTO migrations (name, applied_at) VALUES (?, ?)",
  );

  for (const name of fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    if (applied.get(name)) continue;
    const sql = fs.readFileSync(path.join(directory, name), "utf8");
    database.exec("BEGIN IMMEDIATE");
    try {
      database.exec(sql);
      record.run(name, new Date().toISOString());
      database.exec("COMMIT");
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }
}

module.exports = { openDatabase, migrate };
