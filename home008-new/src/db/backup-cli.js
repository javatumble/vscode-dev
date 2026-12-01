const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("./database");

async function main() {
  const databasePath = path.resolve(
    process.env.DATABASE_PATH || path.join("data", "pawlog.sqlite"),
  );
  if (!fs.existsSync(databasePath))
    throw new Error(`Database does not exist: ${databasePath}`);
  const defaultName = `pawlog-${new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-")}.sqlite`;
  const backupPath = path.resolve(
    process.env.BACKUP_PATH || path.join("backups", defaultName),
  );
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  const db = openDatabase(databasePath);
  try {
    await db.backup(backupPath);
    console.log(`Online backup complete: ${backupPath}`);
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
