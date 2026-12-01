const { openDatabase, migrate, audit } = require("./index");
const { hashPassword } = require("../services/password");

async function seed() {
  const db = openDatabase();
  migrate(db);
  if (
    db.prepare("SELECT 1 FROM users WHERE email = ?").get("owner@example.test")
  ) {
    console.log("Seed data already exists.");
    db.close();
    return;
  }
  const passwordHash = await hashPassword("ChangeMe-Seed-2026!");
  db.transaction(() => {
    const owner = db
      .prepare(
        "INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
      )
      .run("owner@example.test", passwordHash, "Sample Owner");
    const viewer = db
      .prepare(
        "INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
      )
      .run("viewer@example.test", passwordHash, "Sample Viewer");
    const household = db
      .prepare("INSERT INTO households (name) VALUES (?)")
      .run("Sample Household");
    db.prepare("INSERT INTO household_members VALUES (?, ?, 'owner')").run(
      household.lastInsertRowid,
      owner.lastInsertRowid,
    );
    db.prepare("INSERT INTO household_members VALUES (?, ?, 'viewer')").run(
      household.lastInsertRowid,
      viewer.lastInsertRowid,
    );
    const livingRoom = db
      .prepare("INSERT INTO rooms (household_id, name, notes) VALUES (?, ?, ?)")
      .run(household.lastInsertRowid, "Living Room", "Main floor");
    const office = db
      .prepare("INSERT INTO rooms (household_id, name) VALUES (?, ?)")
      .run(household.lastInsertRowid, "Office");
    const electronics = db
      .prepare("INSERT INTO categories (household_id, name) VALUES (?, ?)")
      .run(household.lastInsertRowid, "Electronics");
    const furniture = db
      .prepare("INSERT INTO categories (household_id, name) VALUES (?, ?)")
      .run(household.lastInsertRowid, "Furniture");
    db.prepare(
      `INSERT INTO items (household_id, room_id, category_id, name, description, serial_number, purchase_date,
      purchase_price_cents, replacement_value_cents, warranty_expires_on, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      household.lastInsertRowid,
      office.lastInsertRowid,
      electronics.lastInsertRowid,
      "Sample laptop",
      "Seed record only; no real documents are attached.",
      "DEMO-SERIAL-001",
      "2025-02-15",
      129900,
      149900,
      "2028-02-15",
      "Replace this sample with your own record.",
    );
    db.prepare(
      `INSERT INTO items (household_id, room_id, category_id, name, description, purchase_price_cents, replacement_value_cents)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      household.lastInsertRowid,
      livingRoom.lastInsertRowid,
      furniture.lastInsertRowid,
      "Sample bookcase",
      "Demonstration inventory item.",
      22500,
      30000,
    );
    audit(db, {
      householdId: household.lastInsertRowid,
      userId: owner.lastInsertRowid,
      action: "seed.created",
    });
  })();
  db.close();
  console.log(
    "Seeded owner@example.test and viewer@example.test with password ChangeMe-Seed-2026!",
  );
}

seed().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
