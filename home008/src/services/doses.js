function recordDoseEvent(db, input) {
  const record = db.transaction(() => {
    const existing = db
      .prepare("SELECT * FROM dose_events WHERE idempotency_key = ?")
      .get(input.idempotencyKey);
    if (existing) return { event: existing, duplicate: true };

    if (input.scheduledDoseId) {
      const dose = db
        .prepare(
          `
        SELECT sd.id, ms.medication_id
        FROM scheduled_doses sd
        JOIN medication_schedules ms ON ms.id = sd.schedule_id
        WHERE sd.id = ?
      `,
        )
        .get(input.scheduledDoseId);
      if (!dose || dose.medication_id !== input.medicationId)
        throw new Error("Scheduled dose does not match medication");
    }

    const result = db
      .prepare(
        `
      INSERT INTO dose_events
        (scheduled_dose_id, medication_id, caregiver_id, event_type, occurred_at, note, idempotency_key)
      VALUES
        (@scheduledDoseId, @medicationId, @caregiverId, @eventType, @occurredAt, @note, @idempotencyKey)
    `,
      )
      .run({
        ...input,
        scheduledDoseId: input.scheduledDoseId || null,
        note: input.note || null,
      });
    return {
      event: db
        .prepare("SELECT * FROM dose_events WHERE id = ?")
        .get(result.lastInsertRowid),
      duplicate: false,
    };
  });
  return record();
}

module.exports = { recordDoseEvent };
