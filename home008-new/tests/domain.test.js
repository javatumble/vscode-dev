const { openDatabase } = require("../src/db/database");
const { migrate } = require("../src/db/migrations");
const {
  generateSchedule,
  localToUtc,
  doseState,
} = require("../src/services/schedule");
const {
  createDoseService,
  replacePrescription,
} = require("../src/services/doses");

describe("schedule generation", () => {
  test("generates multiple daily doses within prescription dates", () => {
    const doses = generateSchedule(
      {
        id: 7,
        start_date: "2026-03-07",
        end_date: "2026-03-08",
        timezone: "America/New_York",
        schedule_json: { times: ["08:00", "20:00"] },
      },
      "2026-03-10",
    );
    expect(doses).toHaveLength(4);
    expect(doses[0].scheduledFor).toBe("2026-03-07T13:00:00.000Z");
    expect(doses[2].scheduledFor).toBe("2026-03-08T12:00:00.000Z");
  });

  test("as-needed prescriptions do not generate scheduled doses", () => {
    expect(
      generateSchedule(
        {
          id: 1,
          start_date: "2026-01-01",
          timezone: "UTC",
          schedule_json: { asNeeded: true },
        },
        "2026-01-10",
      ),
    ).toEqual([]);
  });

  test("rejects a nonexistent daylight-saving local time", () => {
    expect(() => localToUtc("2026-03-08", "02:30", "America/New_York")).toThrow(
      /does not exist/,
    );
  });

  test.each([
    ["completed", { event_type: "completed" }],
    ["skipped", { event_type: "skipped" }],
    ["late", null, "2026-01-01T10:10:00Z"],
    ["missed", null, "2026-01-01T11:00:00Z"],
  ])("returns %s state", (expected, event, now = "2026-01-01T10:00:00Z") => {
    expect(doseState("2026-01-01T10:00:00Z", event, new Date(now))).toBe(
      expected,
    );
  });
});

describe("dose persistence", () => {
  let db;
  beforeEach(() => {
    db = openDatabase(":memory:");
    migrate(db);
    db.exec(`INSERT INTO households VALUES (1,'Home','UTC','2026-01-01T00:00:00Z');
      INSERT INTO users VALUES (1,'a@example.test','x','A','2026-01-01T00:00:00Z');
      INSERT INTO household_memberships VALUES (1,1,'owner');
      INSERT INTO pets (id,household_id,name,species) VALUES (1,1,'Milo','Cat');
      INSERT INTO medications (id,household_id,name) VALUES (1,1,'Demo medicine');
      INSERT INTO prescriptions VALUES (1,1,1,1,'1 unit','{"times":["10:00"]}','2026-01-01',NULL,'UTC',NULL,'2026-01-01T00:00:00Z');
      INSERT INTO scheduled_doses VALUES (1,1,1,'2026-01-01T10:00:00Z');`);
  });
  afterEach(() => db.close());

  test("records once and treats retry as duplicate", () => {
    const service = createDoseService(
      db,
      () => new Date("2026-01-01T10:05:00Z"),
    );
    const input = {
      householdId: 1,
      prescriptionId: 1,
      scheduledDoseId: 1,
      eventType: "completed",
      userId: 1,
      requestId: "request-1",
    };
    expect(service.record(input).duplicate).toBe(false);
    expect(service.record(input).duplicate).toBe(true);
    expect(
      db.prepare("SELECT count(*) count FROM dose_administration_events").get()
        .count,
    ).toBe(1);
  });

  test("prescription replacement preserves old record", () => {
    const id = replacePrescription(db, 1, 1, {
      dosage: "2 units",
      schedule: { times: ["09:00"] },
      startDate: "2026-02-01",
    });
    expect(
      db.prepare("SELECT replaced_by_id FROM prescriptions WHERE id = 1").get()
        .replaced_by_id,
    ).toBe(id);
    expect(
      db.prepare("SELECT count(*) count FROM prescriptions").get().count,
    ).toBe(2);
  });
});
