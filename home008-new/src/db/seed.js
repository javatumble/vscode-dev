const { hashPassword } = require("../security/passwords");

async function seed(db, options = {}) {
  const now = options.now || "2026-01-15T09:00:00.000Z";
  const password = options.password || "PawLogDemo!2026";
  const passwordHash = await hashPassword(password);
  const insertUser = db.prepare(`INSERT OR IGNORE INTO users
    (id,email,password_hash,display_name,created_at) VALUES (?,?,?,?,?)`);
  db.transaction(() => {
    db.prepare("INSERT OR IGNORE INTO households VALUES (1,?,?,?)").run(
      "Demo Household",
      "America/New_York",
      now,
    );
    insertUser.run(1, "owner@pawlog.test", passwordHash, "Demo Owner", now);
    insertUser.run(
      2,
      "caregiver@pawlog.test",
      passwordHash,
      "Demo Caregiver",
      now,
    );
    insertUser.run(3, "viewer@pawlog.test", passwordHash, "Demo Viewer", now);
    db.prepare(
      "INSERT OR IGNORE INTO household_memberships VALUES (1,?,?)",
    ).run(1, "owner");
    db.prepare(
      "INSERT OR IGNORE INTO household_memberships VALUES (1,?,?)",
    ).run(2, "caregiver");
    db.prepare(
      "INSERT OR IGNORE INTO household_memberships VALUES (1,?,?)",
    ).run(3, "viewer");
    db.prepare(
      `INSERT OR IGNORE INTO pets
      (id,household_id,name,species,breed,birth_date) VALUES (1,1,'Milo','Cat','Domestic shorthair','2021-04-10')`,
    ).run();
    db.prepare(
      `INSERT OR IGNORE INTO caregivers
      (id,household_id,name,phone,relationship) VALUES (1,1,'Demo Caregiver','555-0100','Friend')`,
    ).run();
    db.prepare(
      `INSERT OR IGNORE INTO medications
      (id,household_id,name,strength,instructions) VALUES (1,1,'Sample medication','5 mg','Use only as directed by a veterinarian')`,
    ).run();
    db.prepare(
      `INSERT OR IGNORE INTO prescriptions
      (id,household_id,pet_id,medication_id,dosage,schedule_json,start_date,end_date,timezone,created_at)
      VALUES (1,1,1,1,'1 tablet','{"times":["08:00","20:00"]}','2026-01-01',NULL,'America/New_York',?)`,
    ).run(now);
    db.prepare(
      `INSERT OR IGNORE INTO scheduled_doses
      (id,household_id,prescription_id,scheduled_for) VALUES (1,1,1,'2026-01-15T13:00:00.000Z')`,
    ).run();
  })();
  return { email: "owner@pawlog.test", password };
}

module.exports = { seed };
