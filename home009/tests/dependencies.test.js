const {
  addDependency,
  wouldCreateCycle,
} = require("../src/services/dependencies");
const { createTestDatabase } = require("./helpers");

describe("task dependency cycles", () => {
  let db;
  beforeEach(() => {
    db = createTestDatabase();
    const insert = db.prepare(
      "INSERT INTO tasks (id, project_id, title) VALUES (?, 1, ?)",
    );
    insert.run(1, "Demo");
    insert.run(2, "Remove cabinets");
    insert.run(3, "Install cabinets");
  });
  afterEach(() => db.close());

  test("allows an acyclic chain", () => {
    addDependency(db, 1, 2, 1);
    addDependency(db, 1, 3, 2);
    expect(wouldCreateCycle(db, 1, 3, 1)).toBe(false);
  });

  test("detects a transitive cycle before saving", () => {
    addDependency(db, 1, 2, 1);
    addDependency(db, 1, 3, 2);
    expect(wouldCreateCycle(db, 1, 1, 3)).toBe(true);
    expect(() => addDependency(db, 1, 1, 3)).toThrow("create a cycle");
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM task_dependencies").get().count,
    ).toBe(2);
  });
});
