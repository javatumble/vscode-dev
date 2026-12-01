const { createDatabase, migrate } = require("./index");
const { hashPassword } = require("../security/passwords");

const db = createDatabase();
migrate(db);

db.transaction(() => {
  db.prepare("INSERT OR IGNORE INTO households (id, name) VALUES (1, ?)").run(
    "Maple House",
  );
  const addUser = db.prepare(
    "INSERT OR IGNORE INTO users (id, email, password_hash, display_name) VALUES (?, ?, ?, ?)",
  );
  addUser.run(1, "alex@example.com", hashPassword("demo-password"), "Alex");
  addUser.run(2, "sam@example.com", hashPassword("demo-password"), "Sam");
  addUser.run(3, "jordan@example.com", hashPassword("demo-password"), "Jordan");

  const days = JSON.stringify([
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
  ]);
  const addMember = db.prepare(
    "INSERT OR IGNORE INTO memberships (household_id, user_id, role, age, available_days) VALUES (1, ?, ?, ?, ?)",
  );
  addMember.run(1, "adult", 38, days);
  addMember.run(2, "member", 16, days);
  addMember.run(
    3,
    "member",
    11,
    JSON.stringify(["Monday", "Wednesday", "Friday", "Saturday"]),
  );

  const addChore = db.prepare(
    "INSERT OR IGNORE INTO chores (id, household_id, name, points, min_age, recurrence_rule, preferred_days) VALUES (?, 1, ?, ?, ?, ?, ?)",
  );
  addChore.run(
    1,
    "Kitchen reset",
    5,
    12,
    JSON.stringify({ frequency: "weekly" }),
    JSON.stringify(["Monday"]),
  );
  addChore.run(
    2,
    "Bins and recycling",
    3,
    10,
    JSON.stringify({ frequency: "weekly" }),
    JSON.stringify(["Wednesday"]),
  );
  addChore.run(
    3,
    "Bathroom clean",
    6,
    14,
    JSON.stringify({ frequency: "weekly" }),
    JSON.stringify(["Saturday"]),
  );
  addChore.run(
    4,
    "Living room tidy",
    2,
    8,
    JSON.stringify({ frequency: "weekly" }),
    JSON.stringify(["Friday"]),
  );
})();

db.close();
console.log("Seed complete. Sign in as alex@example.com with demo-password.");
