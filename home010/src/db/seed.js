const { openDatabase, migrate } = require("./index");
const { hashPassword } = require("../security/passwords");

async function seed() {
  const db = openDatabase();
  migrate(db);
  const email = "alex.morgan@example.test";
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
    console.log("Seed data already exists.");
    db.close();
    return;
  }
  const passwordHash = await hashPassword("ReadyHome!2026");
  const household = db
    .prepare("INSERT INTO households (name) VALUES ('Morgan Household')")
    .run();
  const householdId = household.lastInsertRowid;
  db.prepare(
    `INSERT INTO users (household_id, email, display_name, password_hash, role) VALUES (?, ?, 'Alex Morgan', ?, 'owner')`,
  ).run(householdId, email, passwordHash);
  const addEntry = db.prepare(
    `INSERT INTO plan_entries (household_id, kind, scenario, title, details, sensitive, completed) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const entries = [
    [
      "member",
      "All hazards",
      "Alex Morgan",
      "Primary coordinator; verify everyone checks in.",
      0,
      0,
    ],
    [
      "member",
      "All hazards",
      "Jordan Morgan",
      "Carries backup house keys.",
      0,
      0,
    ],
    [
      "contact",
      "All hazards",
      "Casey Lee - out-of-area contact",
      "555-010-2400",
      1,
      0,
    ],
    [
      "location",
      "Wildfire",
      "Neighborhood meeting point",
      "Community library north entrance.",
      0,
      0,
    ],
    [
      "checklist",
      "Wildfire",
      "Load go-kits and pet carrier",
      "Place kits by the vehicle before departure.",
      0,
      1,
    ],
    [
      "checklist",
      "Power outage",
      "Unplug sensitive electronics",
      "Leave one lamp switched on.",
      0,
      0,
    ],
    [
      "utility",
      "All hazards",
      "Main water shutoff",
      "Garage west wall. Turn clockwise with stored wrench.",
      1,
      0,
    ],
    [
      "document",
      "All hazards",
      "Insurance inventory",
      "Printed copy in red household binder; encrypted backup on USB.",
      1,
      0,
    ],
    [
      "pet",
      "Wildfire",
      "Miso the cat",
      "Carrier, seven days of food, medication card, collapsible bowl.",
      0,
      0,
    ],
    [
      "accessibility",
      "Power outage",
      "Refrigerated medication",
      "Move to insulated medical cooler; use thermometer card.",
      1,
      0,
    ],
  ];
  for (const entry of entries) addEntry.run(householdId, ...entry);
  const addSupply = db.prepare(
    `INSERT INTO supply_items (household_id, kit_name, name, quantity, unit, target_quantity, expiration_date, scenario) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  addSupply.run(
    householdId,
    "Hall closet go-kit",
    "Water",
    10,
    "liters",
    12,
    "2027-03-01",
    "All hazards",
  );
  addSupply.run(
    householdId,
    "Hall closet go-kit",
    "Flashlight batteries",
    8,
    "cells",
    8,
    "2028-06-01",
    "Power outage",
  );
  addSupply.run(
    householdId,
    "Pet kit",
    "Cat food",
    7,
    "days",
    7,
    "2027-01-15",
    "Wildfire",
  );
  db.prepare(
    `INSERT INTO drills (household_id, scenario, occurred_on, duration_minutes, participants, notes) VALUES (?, 'Wildfire evacuation', '2026-09-12', 11, 'Alex, Jordan', 'Pet carrier slowed departure; moved it near the kit.')`,
  ).run(householdId);
  console.log(
    "Seeded fictional household. Login: alex.morgan@example.test / ReadyHome!2026",
  );
  db.close();
}

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
