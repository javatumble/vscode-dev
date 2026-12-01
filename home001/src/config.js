const path = require("node:path");
const { z } = require("zod");
require("dotenv").config();

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_PATH: z
    .string()
    .min(1)
    .default(path.join(process.cwd(), "data", "maintenance.db")),
  SESSION_SECRET: z
    .string()
    .min(32)
    .default("development-only-secret-change-me-now"),
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(
    `Invalid environment: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", ")}`,
  );
}

if (
  parsed.data.NODE_ENV === "production" &&
  parsed.data.SESSION_SECRET === "development-only-secret-change-me-now"
) {
  throw new Error("SESSION_SECRET must be set in production");
}

module.exports = {
  ...parsed.data,
  secureCookies: parsed.data.NODE_ENV === "production",
  trustProxy: parsed.data.TRUST_PROXY === "true",
};
