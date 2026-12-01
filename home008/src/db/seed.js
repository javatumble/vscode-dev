require("dotenv").config();
const crypto = require("node:crypto");
const { openDatabase, migrate } = require("./index");
const { materializeSchedules } = require("../services/schedule");

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

function seed(db) {
  if (db.prepare("SELECT COUNT(*) AS count FROM households").get().count)
    return;
  const insert = db.transaction(() => {
    const householdId = Number(
      db
        .prepare("INSERT INTO households (name, timezone) VALUES (?, ?)")
        .run("Demo household", "America/New_York").lastInsertRowid,
    );
    const caregiverId = Number(
      db
        .prepare(
          `
      INSERT INTO caregivers (household_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'owner')
    `,
        )
        .run(
          householdId,
          "Alex Morgan",
          "alex@example.com",
          hashPassword("demo-password"),
        ).lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO caregivers (household_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'caregiver')`,
    ).run(
      householdId,
      "Sam Lee",
      "sam@example.com",
      hashPassword("demo-password"),
    );
    const petId = Number(
      db
        .prepare(
          `
      INSERT INTO pets (household_id, name, species, breed, birth_date, allergies, veterinary_contact)
      VALUES (?, 'Milo', 'Dog', 'Beagle mix', '2020-05-12', 'Chicken sensitivity', 'Greenwood Veterinary Clinic, 555-0142')
    `,
        )
        .run(householdId).lastInsertRowid,
    );
    const medicationId = Number(
      db
        .prepare(
          `
      INSERT INTO medications (pet_id, name, dosage, instructions, prescribed_by)
      VALUES (?, 'Carprofen', '25 mg', 'Give with food', 'Dr. Rivera')
    `,
        )
        .run(petId).lastInsertRowid,
    );
    const today = new Date().toISOString().slice(0, 10);
    const scheduleId = Number(
      db
        .prepare(
          `
      INSERT INTO medication_schedules (medication_id, effective_from, times_json, timezone)
      VALUES (?, ?, ?, 'America/New_York')
    `,
        )
        .run(medicationId, today, JSON.stringify(["08:00", "20:00"]))
        .lastInsertRowid,
    );
    db.prepare(
      `INSERT INTO feedings (pet_id, caregiver_id, occurred_at, food, amount) VALUES (?, ?, ?, 'Sensitive stomach kibble', '1 cup')`,
    ).run(petId, caregiverId, new Date().toISOString());
    db.prepare(
      `INSERT INTO weights (pet_id, caregiver_id, measured_at, weight, unit) VALUES (?, ?, ?, 31.4, 'lb')`,
    ).run(petId, caregiverId, new Date().toISOString());
    db.prepare(
      `INSERT INTO vaccinations (pet_id, name, administered_on, due_on, provider) VALUES (?, 'Rabies', '2025-06-10', '2028-06-10', 'Greenwood Veterinary Clinic')`,
    ).run(petId);
    db.prepare(
      `INSERT INTO appointments (pet_id, starts_at, clinic, reason) VALUES (?, ?, 'Greenwood Veterinary Clinic', 'Annual wellness exam')`,
    ).run(petId, new Date(Date.now() + 14 * 86400000).toISOString());
    materializeSchedules(
      db,
      [
        {
          id: scheduleId,
          effectiveFrom: today,
          effectiveTo: null,
          times: ["08:00", "20:00"],
          timezone: "America/New_York",
        },
      ],
      today,
      today,
    );
  });
  insert();
}

if (require.main === module) {
  const db = openDatabase();
  migrate(db);
  seed(db);
  db.close();
  console.log("Seed complete. Sign in with alex@example.com / demo-password");
}

module.exports = { hashPassword, seed };
