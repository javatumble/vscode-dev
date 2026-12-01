const { openDatabase, migrate } = require("./index");
const { hashPassword } = require("../services/passwords");

async function seed() {
  const db = openDatabase();
  migrate(db);
  const email = "owner@example.com";
  let user = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (!user) {
    const passwordHash = await hashPassword("renovate123!");
    const result = db
      .prepare(
        "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
      )
      .run("Alex Morgan", email, passwordHash);
    user = { id: Number(result.lastInsertRowid) };
  }
  let household = db
    .prepare("SELECT id FROM households WHERE name = 'Maple Street House'")
    .get();
  if (!household) {
    household = {
      id: Number(
        db
          .prepare(
            "INSERT INTO households (name) VALUES ('Maple Street House')",
          )
          .run().lastInsertRowid,
      ),
    };
    db.prepare(
      "INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, 'owner')",
    ).run(household.id, user.id);
  }
  if (
    !db
      .prepare("SELECT 1 FROM projects WHERE household_id = ?")
      .get(household.id)
  ) {
    const projectId = Number(
      db
        .prepare(
          `
      INSERT INTO projects (household_id, name, description, status, base_budget_minor, start_date, target_date)
      VALUES (?, 'Kitchen renovation', 'A brighter, more functional kitchen with durable finishes.', 'active', 4200000, '2026-09-15', '2027-01-30')
    `,
        )
        .run(household.id).lastInsertRowid,
    );
    const demoPhase = Number(
      db
        .prepare(
          "INSERT INTO phases (project_id, name, position) VALUES (?, 'Demolition', 1)",
        )
        .run(projectId).lastInsertRowid,
    );
    const buildPhase = Number(
      db
        .prepare(
          "INSERT INTO phases (project_id, name, position) VALUES (?, 'Build & finish', 2)",
        )
        .run(projectId).lastInsertRowid,
    );
    const task = db.prepare(
      "INSERT INTO tasks (project_id, phase_id, title, status, estimate_minor, actual_minor, due_date, assignee) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const demoId = Number(
      task.run(
        projectId,
        demoPhase,
        "Remove old cabinets",
        "done",
        90000,
        87500,
        "2026-09-25",
        "Alex",
      ).lastInsertRowid,
    );
    const electricalId = Number(
      task.run(
        projectId,
        buildPhase,
        "Electrical rough-in",
        "in_progress",
        375000,
        150000,
        "2026-11-05",
        "Northstar Electric",
      ).lastInsertRowid,
    );
    const cabinetId = Number(
      task.run(
        projectId,
        buildPhase,
        "Install cabinets",
        "ready",
        1280000,
        0,
        "2026-11-20",
        "Alex",
      ).lastInsertRowid,
    );
    db.prepare(
      "INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?), (?, ?)",
    ).run(electricalId, demoId, cabinetId, electricalId);
    const contractorId = Number(
      db
        .prepare(
          "INSERT INTO contractors (project_id, name, trade, email, phone) VALUES (?, 'Northstar Electric', 'Electrical', 'hello@northstar.test', '555-0142')",
        )
        .run(projectId).lastInsertRowid,
    );
    db.prepare(
      "INSERT INTO quotes (project_id, contractor_id, description, amount_minor, status, quoted_on) VALUES (?, ?, 'Rewire kitchen and add circuits', 375000, 'accepted', '2026-09-20')",
    ).run(projectId, contractorId);
    db.prepare(
      "INSERT INTO contractor_contacts (contractor_id, contacted_at, method, summary, created_by) VALUES (?, '2026-10-28', 'phone', 'Confirmed inspection window and fixture locations.', ?)",
    ).run(contractorId, user.id);
    db.prepare(
      "INSERT INTO purchases (project_id, task_id, item, vendor, status, amount_minor, purchased_on) VALUES (?, ?, 'Shaker cabinet deposit', 'Craft Millworks', 'ordered', 640000, '2026-10-02')",
    ).run(projectId, cabinetId);
    db.prepare(
      "INSERT INTO decisions (project_id, title, outcome, rationale, decided_on, created_by) VALUES (?, 'Countertop material', 'Quartz in warm white', 'Lower maintenance than marble and available within schedule.', '2026-10-12', ?)",
    ).run(projectId, user.id);
    db.prepare(
      "INSERT INTO change_orders (project_id, title, scope_change, budget_delta_minor) VALUES (?, 'Pantry pull-outs', 'Add three full-height pull-out pantry units.', 185000)",
    ).run(projectId);
    db.prepare(
      "INSERT INTO notes (project_id, body, created_by) VALUES (?, 'Keep two spare backsplash boxes after installation.', ?)",
    ).run(projectId, user.id);
  }
  db.close();
  console.log("Seed complete. Login: owner@example.com / renovate123!");
}

seed().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
