const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("./db/database");
const { migrate } = require("./db/migrate");
const { createApp } = require("./app");

const databasePath = process.env.DATABASE_PATH || "data/pantry.sqlite";
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const db = openDatabase(databasePath);
migrate(db);
const port = Number(process.env.PORT) || 3000;
const server = createApp(db).listen(port, () =>
  console.log(`Pantry Ledger listening on http://localhost:${port}`),
);

function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
