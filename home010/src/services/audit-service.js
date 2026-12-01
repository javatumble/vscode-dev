function audit(
  db,
  context,
  action,
  entityType = null,
  entityId = null,
  metadata = {},
) {
  db.prepare(
    `INSERT INTO audit_events (household_id, user_id, action, entity_type, entity_id, metadata)
    VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(
    context.householdId || null,
    context.userId || null,
    action,
    entityType,
    entityId,
    JSON.stringify(metadata),
  );
}

function purgeOldAuditEvents(db, retentionDays) {
  return db
    .prepare("DELETE FROM audit_events WHERE created_at < datetime('now', ?)")
    .run(`-${retentionDays} days`).changes;
}

module.exports = { audit, purgeOldAuditEvents };
