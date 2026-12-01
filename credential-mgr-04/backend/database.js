const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const dataDirectory = path.join(__dirname, "..", "data");
const databasePath = path.join(dataDirectory, "credentials.db");

function initializeDatabase() {
  fs.mkdirSync(dataDirectory, { recursive: true });
  const database = new DatabaseSync(databasePath);

  database.exec(`
    CREATE TABLE IF NOT EXISTS credentials (
      id TEXT PRIMARY KEY,
      website TEXT NOT NULL,
      url TEXT,
      username TEXT NOT NULL,
      password TEXT NOT NULL,
      category TEXT NOT NULL,
      notes TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  database.close();
}

module.exports = { initializeDatabase };
