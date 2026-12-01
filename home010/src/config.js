const path = require("node:path");

const root = path.resolve(__dirname, "..");

module.exports = {
  port: Number(process.env.PORT || 3000),
  databasePath:
    process.env.DATABASE_PATH || path.join(root, "data", "planner.db"),
  sessionSecret:
    process.env.SESSION_SECRET || "development-only-change-this-secret",
  secureCookies: process.env.COOKIE_SECURE === "true",
  retentionDays: Math.max(30, Number(process.env.RETENTION_DAYS || 365)),
  root,
};
