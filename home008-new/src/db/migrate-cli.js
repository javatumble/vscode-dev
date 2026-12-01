const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("./database");
const { migrate } = require("./migrations");

const databasePath = path.resolve(
  process.env.DATABASE_PATH || path.join("data", "pawlog.sqlite"),
);
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const db = openDatabase(databasePath);
try {
  migrate(db);
  console.log(`Migrations complete: ${databasePath}`);
} finally {
  db.close();
}
