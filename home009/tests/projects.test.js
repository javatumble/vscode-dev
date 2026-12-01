const {
  approveChangeOrder,
  assertProjectRole,
  calculateProjectTotals,
  canTransitionProject,
} = require("../src/services/projects");
const { createTestDatabase } = require("./helpers");

describe("project rules", () => {
  let db;
  beforeEach(() => {
    db = createTestDatabase();
  });
  afterEach(() => db.close());

  test("enforces household role permissions", () => {
    expect(assertProjectRole(db, 1, 1, "owner").role).toBe("owner");
    expect(assertProjectRole(db, 2, 1, "viewer").role).toBe("viewer");
    expect(() => assertProjectRole(db, 2, 1, "editor")).toThrow("permission");
    expect(() => assertProjectRole(db, 99, 1, "viewer")).toThrow("not found");
  });

  test("enforces project status transitions", () => {
    expect(canTransitionProject("planning", "active")).toBe(true);
    expect(canTransitionProject("planning", "completed")).toBe(false);
    expect(canTransitionProject("completed", "active")).toBe(true);
  });

  test("recalculates totals from source records", () => {
    db.prepare(
      "INSERT INTO tasks (project_id, title, estimate_minor, actual_minor) VALUES (1, 'Work', 600000, 250000)",
    ).run();
    db.prepare(
      "INSERT INTO purchases (project_id, item, status, amount_minor) VALUES (1, 'Tile', 'received', 125000)",
    ).run();
    db.prepare(
      "INSERT INTO purchases (project_id, item, status, amount_minor) VALUES (1, 'Returned sink', 'returned', 50000)",
    ).run();
    expect(calculateProjectTotals(db, 1)).toMatchObject({
      task_estimates_minor: 600000,
      actual_minor: 375000,
      revised_budget_minor: 1000000,
      variance_minor: 625000,
    });
  });

  test("approves scope and budget atomically for owners", () => {
    const result = db
      .prepare(
        "INSERT INTO change_orders (project_id, title, scope_change, budget_delta_minor) VALUES (1, 'Add pantry', 'Frame a pantry', 150000)",
      )
      .run();
    const totals = approveChangeOrder(db, result.lastInsertRowid, 1);
    expect(totals.revised_budget_minor).toBe(1150000);
    expect(
      db
        .prepare("SELECT status FROM change_orders WHERE id = ?")
        .get(result.lastInsertRowid).status,
    ).toBe("approved");
    expect(
      db.prepare("SELECT amount_minor FROM project_budget_adjustments").get()
        .amount_minor,
    ).toBe(150000);
  });

  test("rolls back change order approval when authorization fails", () => {
    const result = db
      .prepare(
        "INSERT INTO change_orders (project_id, title, scope_change, budget_delta_minor) VALUES (1, 'Skylight', 'Add skylight', 200000)",
      )
      .run();
    expect(() => approveChangeOrder(db, result.lastInsertRowid, 2)).toThrow(
      "permission",
    );
    expect(
      db
        .prepare("SELECT status FROM change_orders WHERE id = ?")
        .get(result.lastInsertRowid).status,
    ).toBe("proposed");
    expect(
      db
        .prepare("SELECT COUNT(*) AS count FROM project_budget_adjustments")
        .get().count,
    ).toBe(0);
  });
});
