const { openDatabase, migrate } = require("../src/db");
const { hashPassword } = require("../src/domain/password");

async function seed() {
  const db = openDatabase();
  migrate(db);
  if (
    db.prepare("SELECT 1 FROM users WHERE email = 'demo@example.com'").get()
  ) {
    console.log("Demo data already exists.");
    db.close();
    return;
  }
  const passwordHash = await hashPassword("demo-household");
  db.transaction(() => {
    const householdId = db
      .prepare("INSERT INTO households (name) VALUES ('Juniper House')")
      .run().lastInsertRowid;
    const userId = db
      .prepare(
        "INSERT INTO users (household_id, name, email, password_hash, role) VALUES (?, 'Morgan', 'demo@example.com', ?, 'owner')",
      )
      .run(householdId, passwordHash).lastInsertRowid;
    const morgan = db
      .prepare("INSERT INTO members (household_id, name) VALUES (?, 'Morgan')")
      .run(householdId).lastInsertRowid;
    const sam = db
      .prepare("INSERT INTO members (household_id, name) VALUES (?, 'Sam')")
      .run(householdId).lastInsertRowid;
    const category = db.prepare(
      "INSERT INTO categories (household_id, name, color) VALUES (?, ?, ?)",
    );
    const housing = category.run(
      householdId,
      "Housing",
      "#397367",
    ).lastInsertRowid;
    const utilities = category.run(
      householdId,
      "Utilities",
      "#D17B49",
    ).lastInsertRowid;
    const income = category.run(
      householdId,
      "Income",
      "#2F6B9A",
    ).lastInsertRowid;
    category.run(householdId, "Other", "#766C7F");
    const entry =
      db.prepare(`INSERT INTO entries (household_id, category_id, name, kind, amount_minor, autopay, variable, recurrence, start_date, day_of_month, weekday)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const rent = entry.run(
      householdId,
      housing,
      "Rent",
      "bill",
      185000,
      0,
      0,
      "monthly",
      "2026-01-01",
      1,
      null,
    ).lastInsertRowid;
    const power = entry.run(
      householdId,
      utilities,
      "Electric",
      "bill",
      12400,
      1,
      1,
      "monthly",
      "2026-01-12",
      12,
      null,
    ).lastInsertRowid;
    entry.run(
      householdId,
      income,
      "Morgan paycheck",
      "income",
      245000,
      0,
      0,
      "monthly",
      "2026-01-15",
      15,
      null,
    );
    entry.run(
      householdId,
      income,
      "Sam paycheck",
      "income",
      210000,
      0,
      0,
      "monthly",
      "2026-01-30",
      30,
      null,
    );
    const split = db.prepare("INSERT INTO entry_splits VALUES (?, ?, ?)");
    for (const entryId of [rent, power]) {
      split.run(entryId, morgan, 5500);
      split.run(entryId, sam, 4500);
    }
    db.prepare(
      "INSERT INTO audit_events (household_id, actor_user_id, action, entity_type, entity_id) VALUES (?, ?, 'household.seeded', 'household', ?)",
    ).run(householdId, userId, householdId);
  })();
  db.close();
  console.log("Seeded demo@example.com / demo-household");
}

seed().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
