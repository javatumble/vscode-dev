const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("./database");

function migrate(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
  );
  const directory = path.join(__dirname, "migrations");
  const applied = db.prepare("SELECT 1 FROM schema_migrations WHERE name = ?");
  const record = db.prepare("INSERT INTO schema_migrations (name) VALUES (?)");

  for (const name of fs
    .readdirSync(directory)
    .filter((file) => file.endsWith(".sql"))
    .sort()) {
    if (applied.get(name)) continue;
    const sql = fs.readFileSync(path.join(directory, name), "utf8");
    db.transaction(() => {
      db.exec(sql);
      record.run(name);
    }).immediate();
  }
}

if (require.main === module) {
  fs.mkdirSync(
    path.dirname(process.env.DATABASE_PATH || "data/pantry.sqlite"),
    { recursive: true },
  );
  const db = openDatabase();
  migrate(db);
  db.close();
  console.log("Migrations complete");
}

module.exports = { migrate };
