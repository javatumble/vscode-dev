const { openDatabase, migrate } = require("../src/db");

function createTestDatabase() {
  const db = openDatabase(":memory:");
  migrate(db);
  db.prepare(
    "INSERT INTO users (id, name, email, password_hash) VALUES (1, 'Owner', 'owner@example.test', 'test')",
  ).run();
  db.prepare(
    "INSERT INTO users (id, name, email, password_hash) VALUES (2, 'Viewer', 'viewer@example.test', 'test')",
  ).run();
  db.prepare(
    "INSERT INTO households (id, name) VALUES (1, 'Test House')",
  ).run();
  db.prepare(
    "INSERT INTO household_members (household_id, user_id, role) VALUES (1, 1, 'owner')",
  ).run();
  db.prepare(
    "INSERT INTO household_members (household_id, user_id, role) VALUES (1, 2, 'viewer')",
  ).run();
  db.prepare(
    "INSERT INTO projects (id, household_id, name, base_budget_minor) VALUES (1, 1, 'Kitchen', 1000000)",
  ).run();
  return db;
}

module.exports = { createTestDatabase };
