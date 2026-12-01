const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("./db/database");
const { migrate } = require("./db/migrations");
const { createApp } = require("./app");

const port = Number(process.env.PORT || 3000);
const databasePath = path.resolve(
  process.env.DATABASE_PATH || path.join("data", "pawlog.sqlite"),
);
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) {
  console.error("SESSION_SECRET must contain at least 32 characters.");
  process.exit(1);
}
fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const db = openDatabase(databasePath);
migrate(db);
const app = createApp({
  db,
  sessionSecret,
  secureCookies: process.env.NODE_ENV === "production",
});
const server = app.listen(port, () =>
  console.log(`PawLog listening on http://0.0.0.0:${port}`),
);

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received; closing PawLog.`);
  server.close((error) => {
    db.close();
    process.exit(error ? 1 : 0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
