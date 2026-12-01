const path = require("node:path");

require("dotenv").config();

const root = path.resolve(__dirname, "..");

module.exports = {
  port: Number(process.env.PORT || 3000),
  databasePath: path.resolve(
    root,
    process.env.DATABASE_PATH || "data/vault.sqlite",
  ),
  dataDir: path.resolve(root, process.env.DATA_DIR || "data"),
  sessionTtlMs: Number(process.env.SESSION_TTL_HOURS || 24) * 60 * 60 * 1000,
  trustProxy: process.env.TRUST_PROXY === "1",
  isProduction: process.env.NODE_ENV === "production",
  maxUploadBytes: 10 * 1024 * 1024,
};
