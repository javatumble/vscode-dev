const { allocateMoney } = require("../domain/money");
const { occurrenceDates } = require("../domain/recurrence");

function createLedger(db) {
  function entriesForHousehold(householdId) {
    return db
      .prepare(
        `
      SELECT e.*, c.name AS category_name, c.color AS category_color
      FROM entries e LEFT JOIN categories c ON c.id = e.category_id
      WHERE e.household_id = ? AND e.active = 1 ORDER BY e.name
    `,
      )
      .all(householdId);
  }

  function forecast(householdId, fromDate, toDate) {
    const paid = new Set(
      db
        .prepare(
          "SELECT entry_id || ':' || occurrence_date AS key FROM payments WHERE household_id = ?",
        )
        .all(householdId)
        .map((row) => row.key),
    );
    const exceptionQuery = db.prepare(
      "SELECT * FROM recurrence_exceptions WHERE entry_id = ?",
    );
    return entriesForHousehold(householdId)
      .flatMap((entry) =>
        occurrenceDates(
          entry,
          fromDate,
          toDate,
          exceptionQuery.all(entry.id),
        ).map((occurrence) => ({
          ...occurrence,
          entry_id: entry.id,
          name: entry.name,
          kind: entry.kind,
          autopay: entry.autopay,
          category_name: entry.category_name,
          category_color: entry.category_color,
          paid: paid.has(`${entry.id}:${occurrence.date}`),
        })),
      )
      .sort((left, right) => left.date.localeCompare(right.date));
  }

  const recordPayment = db.transaction((householdId, userId, values) => {
    const entry = db
      .prepare("SELECT * FROM entries WHERE id = ? AND household_id = ?")
      .get(values.entryId, householdId);
    if (!entry || entry.kind !== "bill") throw new Error("Bill not found.");
    const existing = db
      .prepare(
        "SELECT id FROM payments WHERE entry_id = ? AND occurrence_date = ?",
      )
      .get(entry.id, values.occurrenceDate);
    if (existing) throw new Error("This occurrence is already paid.");
    const result = db
      .prepare(
        `
      INSERT INTO payments (household_id, entry_id, member_id, occurrence_date, paid_date, amount_minor, note, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        householdId,
        entry.id,
        values.memberId || null,
        values.occurrenceDate,
        values.paidDate,
        values.amountMinor,
        values.note || null,
        userId,
      );

    const splits = db
      .prepare(
        "SELECT member_id, basis_points FROM entry_splits WHERE entry_id = ? ORDER BY member_id",
      )
      .all(entry.id);
    if (splits.length) {
      const allocated = allocateMoney(
        values.amountMinor,
        splits.map((split) => split.basis_points),
      );
      const update = db.prepare(
        "UPDATE members SET balance_minor = balance_minor + ? WHERE id = ? AND household_id = ?",
      );
      splits.forEach((split, index) =>
        update.run(allocated[index], split.member_id, householdId),
      );
      if (values.memberId)
        update.run(-values.amountMinor, values.memberId, householdId);
    }
    db.prepare(
      `INSERT INTO audit_events (household_id, actor_user_id, action, entity_type, entity_id, details_json)
      VALUES (?, ?, 'payment.recorded', 'payment', ?, ?)`,
    ).run(householdId, userId, result.lastInsertRowid, JSON.stringify(values));
    return result.lastInsertRowid;
  });

  return { entriesForHousehold, forecast, recordPayment };
}

module.exports = { createLedger };
