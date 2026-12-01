const { openDatabase, migrate } = require("../src/db");
const planner = require("../src/services/planner-service");

function household(db, name) {
  return Number(
    db.prepare("INSERT INTO households (name) VALUES (?)").run(name)
      .lastInsertRowid,
  );
}

describe("planner service", () => {
  let db;
  let first;
  let second;

  beforeEach(() => {
    db = openDatabase(":memory:");
    migrate(db);
    first = household(db, "First household");
    second = household(db, "Second household");
  });

  afterEach(() => db.close());

  test("isolates entries and deletes by household", () => {
    const entryId = planner.createEntry(
      db,
      { householdId: first },
      {
        kind: "contact",
        scenario: "All hazards",
        title: "First contact",
        details: "555-0100",
      },
    );
    planner.createEntry(
      db,
      { householdId: second },
      {
        kind: "contact",
        scenario: "All hazards",
        title: "Second contact",
        details: "555-0200",
      },
    );

    expect(planner.listEntries(db, first).map((entry) => entry.title)).toEqual([
      "First contact",
    ]);
    expect(
      planner.removeItem(db, { householdId: second }, "entry", entryId),
    ).toBe(false);
    expect(planner.listEntries(db, first)).toHaveLength(1);
  });

  test("excludes sensitive records unless inclusion is explicit", () => {
    planner.createEntry(
      db,
      { householdId: first },
      {
        kind: "document",
        scenario: "All hazards",
        title: "Public binder",
        details: "Hall shelf",
      },
    );
    planner.createEntry(
      db,
      { householdId: first },
      {
        kind: "document",
        scenario: "All hazards",
        title: "Sensitive reference",
        details: "Locked drawer",
        sensitive: true,
      },
    );

    expect(
      planner.getExport(db, first, false).entries.map((entry) => entry.title),
    ).toEqual(["Public binder"]);
    expect(planner.getExport(db, first, true).entries).toHaveLength(2);
    planner.addDrill(
      db,
      { householdId: first },
      {
        scenario: "Medical",
        occurred_on: "2026-10-01",
        duration_minutes: "",
        participants: "Household",
        notes: "Private notes",
        sensitive: true,
      },
    );
    expect(planner.getExport(db, first, false).drills).toHaveLength(0);
    expect(planner.getExport(db, first, true).drills).toHaveLength(1);
  });

  test("calculates scenario readiness from checklist and supply targets", () => {
    planner.createEntry(
      db,
      { householdId: first },
      {
        kind: "checklist",
        scenario: "Storm",
        title: "Move indoors",
        details: "",
        completed: true,
      },
    );
    planner.createEntry(
      db,
      { householdId: first },
      {
        kind: "checklist",
        scenario: "Storm",
        title: "Charge radio",
        details: "",
        completed: false,
      },
    );
    planner.addSupply(
      db,
      { householdId: first },
      {
        kit_name: "Storm kit",
        name: "Water",
        quantity: 4,
        unit: "liters",
        target_quantity: 4,
        expiration_date: "",
        scenario: "Storm",
      },
    );

    expect(planner.getDashboard(db, first).scenarios).toEqual([
      expect.objectContaining({
        scenario: "Storm",
        checklist_done: 1,
        checklist_total: 2,
        supply_ready: 1,
        supply_total: 1,
        percent: 67,
      }),
    ]);
  });
});
