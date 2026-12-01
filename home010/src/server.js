const config = require("./config");
const { openDatabase, migrate } = require("./db");
const { purgeOldAuditEvents } = require("./services/audit-service");
const { createApp } = require("./app");

if (
  process.env.NODE_ENV === "production" &&
  config.sessionSecret.startsWith("development-")
) {
  throw new Error("SESSION_SECRET must be configured in production.");
}

const db = openDatabase();
migrate(db);
purgeOldAuditEvents(db, config.retentionDays);
db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
const server = createApp(db).listen(config.port, () =>
  console.log(
    `Home Continuity Planner listening on http://localhost:${config.port}`,
  ),
);

function shutdown(signal) {
  console.log(`${signal} received; closing cleanly.`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
