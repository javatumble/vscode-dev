const { openDatabase, migrate } = require("../src/db");
const { createLedger } = require("../src/services/ledger");

test("recording a payment atomically updates balances and appends audit history", () => {
  const db = openDatabase(":memory:");
  migrate(db);
  const householdId = db
    .prepare("INSERT INTO households (name) VALUES ('Test')")
    .run().lastInsertRowid;
  const userId = db
    .prepare(
      "INSERT INTO users (household_id, name, email, password_hash) VALUES (?, 'A', 'a@test.dev', 'x:y')",
    )
    .run(householdId).lastInsertRowid;
  const first = db
    .prepare("INSERT INTO members (household_id, name) VALUES (?, 'A')")
    .run(householdId).lastInsertRowid;
  const second = db
    .prepare("INSERT INTO members (household_id, name) VALUES (?, 'B')")
    .run(householdId).lastInsertRowid;
  const entryId = db
    .prepare(
      "INSERT INTO entries (household_id, name, kind, amount_minor, recurrence, start_date) VALUES (?, 'Rent', 'bill', 10001, 'once', '2026-11-01')",
    )
    .run(householdId).lastInsertRowid;
  db.prepare("INSERT INTO entry_splits VALUES (?, ?, ?)").run(
    entryId,
    first,
    5000,
  );
  db.prepare("INSERT INTO entry_splits VALUES (?, ?, ?)").run(
    entryId,
    second,
    5000,
  );

  createLedger(db).recordPayment(householdId, userId, {
    entryId,
    memberId: first,
    occurrenceDate: "2026-11-01",
    paidDate: "2026-11-01",
    amountMinor: 10001,
  });

  expect(
    db.prepare("SELECT balance_minor FROM members WHERE id = ?").get(first)
      .balance_minor,
  ).toBe(-5000);
  expect(
    db.prepare("SELECT balance_minor FROM members WHERE id = ?").get(second)
      .balance_minor,
  ).toBe(5000);
  expect(
    db
      .prepare("SELECT action FROM audit_events WHERE entity_type = 'payment'")
      .get().action,
  ).toBe("payment.recorded");
  expect(() =>
    createLedger(db).recordPayment(householdId, userId, {
      entryId,
      occurrenceDate: "2026-11-01",
      paidDate: "2026-11-01",
      amountMinor: 10001,
    }),
  ).toThrow(/already paid/);
  db.close();
});
