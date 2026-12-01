function createDoseService(db, clock = () => new Date()) {
  const recordTransaction = db.transaction((input) => {
    const existing = db
      .prepare(
        "SELECT * FROM dose_administration_events WHERE household_id = ? AND request_id = ?",
      )
      .get(input.householdId, input.requestId);
    if (existing) return { event: existing, duplicate: true };

    const prescription = db
      .prepare("SELECT id FROM prescriptions WHERE id = ? AND household_id = ?")
      .get(input.prescriptionId, input.householdId);
    if (!prescription) return null;

    if (input.scheduledDoseId) {
      const dose = db
        .prepare(
          "SELECT id FROM scheduled_doses WHERE id = ? AND prescription_id = ? AND household_id = ?",
        )
        .get(input.scheduledDoseId, input.prescriptionId, input.householdId);
      if (!dose) return null;
    }

    const occurredAt = (input.occurredAt || clock()).toISOString();
    const result = db
      .prepare(
        `INSERT INTO dose_administration_events
      (household_id, scheduled_dose_id, prescription_id, event_type, occurred_at, user_id, request_id, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.householdId,
        input.scheduledDoseId || null,
        input.prescriptionId,
        input.eventType,
        occurredAt,
        input.userId,
        input.requestId,
        input.notes || null,
      );
    const event = db
      .prepare("SELECT * FROM dose_administration_events WHERE id = ?")
      .get(result.lastInsertRowid);
    return { event, duplicate: false };
  });

  return { record: recordTransaction };
}

function replacePrescription(
  db,
  householdId,
  oldId,
  replacement,
  clock = () => new Date(),
) {
  return db.transaction(() => {
    const old = db
      .prepare("SELECT * FROM prescriptions WHERE id = ? AND household_id = ?")
      .get(oldId, householdId);
    if (!old || old.replaced_by_id) return null;
    const result = db
      .prepare(
        `INSERT INTO prescriptions
      (household_id, pet_id, medication_id, dosage, schedule_json, start_date, end_date, timezone, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        householdId,
        old.pet_id,
        old.medication_id,
        replacement.dosage,
        JSON.stringify(replacement.schedule),
        replacement.startDate,
        replacement.endDate || null,
        replacement.timezone || old.timezone,
        clock().toISOString(),
      );
    db.prepare(
      "UPDATE prescriptions SET replaced_by_id = ? WHERE id = ? AND household_id = ?",
    ).run(result.lastInsertRowid, oldId, householdId);
    return result.lastInsertRowid;
  })();
}

module.exports = { createDoseService, replacePrescription };
