const Database = require("better-sqlite3");

function openDatabase(
  filename = process.env.DATABASE_PATH || "data/pantry.sqlite",
) {
  const db = new Database(filename);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  return db;
}

module.exports = { openDatabase };
