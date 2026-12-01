const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("./database");
const { migrate } = require("./migrations");
const { seed } = require("./seed");

async function main() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_DEMO_SEED !== "true"
  ) {
    throw new Error(
      "Demo seed is disabled in production. Set ALLOW_DEMO_SEED=true to override.",
    );
  }
  const databasePath = path.resolve(
    process.env.DATABASE_PATH || path.join("data", "pawlog.sqlite"),
  );
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const db = openDatabase(databasePath);
  try {
    migrate(db);
    const credentials = await seed(db, {
      password: process.env.DEMO_PASSWORD || "PawLogDemo!2026",
    });
    console.log(`Demo seed complete: ${databasePath}`);
    if (process.env.NODE_ENV !== "production")
      console.log(`Development login: ${credentials.email}`);
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
