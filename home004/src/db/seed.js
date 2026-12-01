const { DateTime } = require("luxon");
const { openDatabase } = require("./database");
const { hashPassword } = require("../security/passwords");

async function seed() {
  const database = openDatabase();
  const email = "demo@example.com";
  if (database.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    console.log("Demo data already exists.");
    return database.close();
  }
  const passwordHash = await hashPassword("DemoPassword123!");
  database.transaction(() => {
    const household = database
      .prepare(
        "INSERT INTO households (name, timezone, currency) VALUES (?, ?, ?)",
      )
      .run("Demo Home", "America/New_York", "USD");
    database
      .prepare(
        "INSERT INTO users (household_id, email, password_hash) VALUES (?, ?, ?)",
      )
      .run(household.lastInsertRowid, email, passwordHash);
    const meter = database
      .prepare(
        "INSERT INTO meters (household_id, name, utility, unit, rollover_value) VALUES (?, ?, ?, ?, ?)",
      )
      .run(household.lastInsertRowid, "Main water", "water", "gal", 100000);
    database
      .prepare(
        "INSERT INTO anomaly_rules (meter_id, minimum_usage) VALUES (?, ?)",
      )
      .run(meter.lastInsertRowid, 8);
    database
      .prepare(
        "INSERT INTO tariffs (meter_id, rate, effective_at) VALUES (?, ?, ?)",
      )
      .run(
        meter.lastInsertRowid,
        0.012,
        DateTime.utc().minus({ days: 40 }).toISO(),
      );
    const insert = database.prepare(
      "INSERT INTO readings (meter_id, value, recorded_at) VALUES (?, ?, ?)",
    );
    let value = 1200;
    for (let day = 35; day >= 0; day -= 1) {
      value += day < 3 ? 38 : 15 + (day % 4);
      insert.run(
        meter.lastInsertRowid,
        value,
        DateTime.utc().minus({ days: day }).startOf("day").toISO(),
      );
    }
  })();
  database.close();
  console.log("Seeded demo@example.com / DemoPassword123!");
}

seed().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
