require("dotenv").config();
const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("../src/db");

async function backup() {
  const source = process.env.DATABASE_PATH || "./data/pawlog.db";
  const directory = path.resolve(process.env.BACKUP_DIRECTORY || "./backups");
  fs.mkdirSync(directory, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replaceAll(":", "-")
    .replaceAll(".", "-");
  const destination = path.join(directory, `pawlog-${stamp}.db`);
  const db = openDatabase(source);
  try {
    await db.backup(destination);
    console.log(`Backup written to ${destination}`);
  } finally {
    db.close();
  }
}

backup().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
