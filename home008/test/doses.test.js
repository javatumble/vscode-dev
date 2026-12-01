const { testDatabase } = require("./helpers");
const { recordDoseEvent } = require("../src/services/doses");

describe("recordDoseEvent", () => {
  let db;
  let identifiers;

  beforeEach(() => {
    db = testDatabase();
    db.exec(`
      INSERT INTO households (id,name) VALUES (1,'Home');
      INSERT INTO caregivers (id,household_id,name,email,password_hash,role) VALUES (1,1,'Caregiver','c@example.com','x:y','owner');
      INSERT INTO pets (id,household_id,name,species) VALUES (1,1,'Milo','Dog');
      INSERT INTO medications (id,pet_id,name,dosage) VALUES (1,1,'Medicine','5 mg');
      INSERT INTO medication_schedules (id,medication_id,effective_from,times_json,timezone) VALUES (1,1,'2026-01-01','["08:00"]','UTC');
      INSERT INTO scheduled_doses (id,schedule_id,scheduled_for,local_date) VALUES (1,1,'2026-01-01T08:00:00.000Z','2026-01-01');
    `);
    identifiers = {
      scheduledDoseId: 1,
      medicationId: 1,
      caregiverId: 1,
      eventType: "given",
      occurredAt: "2026-01-01T08:02:00.000Z",
      note: null,
      idempotencyKey: "same-request",
    };
  });
  afterEach(() => db.close());

  test("returns the original event when a request is retried", () => {
    const first = recordDoseEvent(db, identifiers);
    const retry = recordDoseEvent(db, identifiers);
    expect(first.duplicate).toBe(false);
    expect(retry.duplicate).toBe(true);
    expect(retry.event.id).toBe(first.event.id);
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM dose_events").get().count,
    ).toBe(1);
  });

  test("keeps an intentional duplicate auditable with a distinct key", () => {
    recordDoseEvent(db, identifiers);
    recordDoseEvent(db, {
      ...identifiers,
      idempotencyKey: "intentional-second-event",
      occurredAt: "2026-01-01T08:05:00.000Z",
    });
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM dose_events").get().count,
    ).toBe(2);
  });

  test("rolls back a mismatched scheduled dose event", () => {
    expect(() =>
      recordDoseEvent(db, { ...identifiers, medicationId: 999 }),
    ).toThrow("does not match");
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM dose_events").get().count,
    ).toBe(0);
  });
});
