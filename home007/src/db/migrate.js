const fs = require("fs");
const path = require("path");
const { openDatabase } = require("./index");

function migrate(database) {
  database.exec(
    "CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  );
  const directory = path.join(__dirname, "migrations");
  const applied = database.prepare("SELECT 1 FROM migrations WHERE name = ?");
  const record = database.prepare("INSERT INTO migrations (name) VALUES (?)");

  for (const name of fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    if (applied.get(name)) continue;
    const sql = fs.readFileSync(path.join(directory, name), "utf8");
    database.transaction(() => {
      database.exec(sql);
      record.run(name);
    })();
  }
}

if (require.main === module) {
  const database = openDatabase();
  migrate(database);
  database.close();
  console.log("Migrations complete");
}

module.exports = { migrate };
