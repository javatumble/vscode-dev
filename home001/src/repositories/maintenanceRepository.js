function createMaintenanceRepository(database) {
  const memberAsset = `
    FROM assets a JOIN home_members hm ON hm.home_id = a.home_id
    WHERE a.id = ? AND hm.user_id = ?
  `;

  return {
    createAsset({
      homeId,
      name,
      category,
      manufacturer,
      model,
      serialNumber,
      installedOn,
      warrantyExpiresOn,
      serviceProvider,
      notes,
    }) {
      const result = database
        .prepare(
          `
        INSERT INTO assets (home_id, name, category, manufacturer, model, serial_number, installed_on,
          warranty_expires_on, service_provider, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          homeId,
          name,
          category,
          manufacturer || null,
          model || null,
          serialNumber || null,
          installedOn || null,
          warrantyExpiresOn || null,
          serviceProvider || null,
          notes || null,
          new Date().toISOString(),
        );
      return Number(result.lastInsertRowid);
    },
    listAssets(homeId, userId, { search = "", limit = 20, offset = 0 } = {}) {
      const query = `%${search}%`;
      return database
        .prepare(
          `
        SELECT a.* FROM assets a JOIN home_members hm ON hm.home_id = a.home_id
        WHERE a.home_id = ? AND hm.user_id = ? AND (a.name LIKE ? OR a.category LIKE ?)
        ORDER BY a.name LIMIT ? OFFSET ?
      `,
        )
        .all(homeId, userId, query, query, limit, offset);
    },
    countAssets(homeId, userId, search = "") {
      const query = `%${search}%`;
      return database
        .prepare(
          `
        SELECT COUNT(*) AS count FROM assets a JOIN home_members hm ON hm.home_id = a.home_id
        WHERE a.home_id = ? AND hm.user_id = ? AND (a.name LIKE ? OR a.category LIKE ?)
      `,
        )
        .get(homeId, userId, query, query).count;
    },
    findAsset(assetId, userId) {
      return database.prepare(`SELECT a.* ${memberAsset}`).get(assetId, userId);
    },
    createTask({
      assetId,
      title,
      notes,
      recurrenceValue,
      recurrenceUnit,
      lastCompletedOn,
      nextDueOn,
      estimatedCostCents,
      serviceProvider,
    }) {
      const result = database
        .prepare(
          `
        INSERT INTO tasks (asset_id, title, notes, recurrence_value, recurrence_unit, last_completed_on,
          next_due_on, estimated_cost_cents, service_provider, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          assetId,
          title,
          notes || null,
          recurrenceValue,
          recurrenceUnit,
          lastCompletedOn || null,
          nextDueOn,
          estimatedCostCents,
          serviceProvider || null,
          new Date().toISOString(),
        );
      return Number(result.lastInsertRowid);
    },
    findTask(taskId, userId) {
      return database
        .prepare(
          `
        SELECT t.*, a.home_id, a.name AS asset_name FROM tasks t JOIN assets a ON a.id = t.asset_id
        JOIN home_members hm ON hm.home_id = a.home_id WHERE t.id = ? AND hm.user_id = ?
      `,
        )
        .get(taskId, userId);
    },
    listTasksForAsset(assetId, userId) {
      return database
        .prepare(
          `
        SELECT t.*, a.name AS asset_name, a.home_id FROM tasks t JOIN assets a ON a.id = t.asset_id
        JOIN home_members hm ON hm.home_id = a.home_id WHERE t.asset_id = ? AND hm.user_id = ?
        ORDER BY t.next_due_on, t.id
      `,
        )
        .all(assetId, userId);
    },
    listTasks(
      userId,
      {
        status = "all",
        search = "",
        today,
        upcomingDate,
        limit = 20,
        offset = 0,
      } = {},
    ) {
      const clauses = ["hm.user_id = ?", "(t.title LIKE ? OR a.name LIKE ?)"];
      const values = [userId, `%${search}%`, `%${search}%`];
      if (status === "overdue") {
        clauses.push("t.next_due_on < ?");
        values.push(today);
      }
      if (status === "upcoming") {
        clauses.push("t.next_due_on >= ?", "t.next_due_on <= ?");
        values.push(today, upcomingDate);
      }
      return database
        .prepare(
          `
        SELECT t.*, a.name AS asset_name, a.home_id, h.name AS home_name FROM tasks t
        JOIN assets a ON a.id = t.asset_id JOIN homes h ON h.id = a.home_id
        JOIN home_members hm ON hm.home_id = h.id WHERE ${clauses.join(" AND ")}
        ORDER BY t.next_due_on, t.id LIMIT ? OFFSET ?
      `,
        )
        .all(...values, limit, offset);
    },
    completeTask({ taskId, userId, completedOn, notes, costCents, nextDueOn }) {
      database.exec("BEGIN IMMEDIATE");
      try {
        database
          .prepare(
            `
          INSERT INTO task_completions (task_id, completed_on, notes, cost_cents, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
          )
          .run(
            taskId,
            completedOn,
            notes || null,
            costCents,
            userId,
            new Date().toISOString(),
          );
        database
          .prepare(
            "UPDATE tasks SET last_completed_on = ?, next_due_on = ? WHERE id = ?",
          )
          .run(completedOn, nextDueOn, taskId);
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
    listCompletions(taskId) {
      return database
        .prepare(
          `
        SELECT tc.*, u.name AS completed_by FROM task_completions tc JOIN users u ON u.id = tc.created_by
        WHERE tc.task_id = ? ORDER BY tc.completed_on DESC, tc.id DESC
      `,
        )
        .all(taskId);
    },
    createDocument({
      assetId,
      name,
      documentType,
      referenceUrl,
      issuedOn,
      expiresOn,
      notes,
    }) {
      return database
        .prepare(
          `
        INSERT INTO documents (asset_id, name, document_type, reference_url, issued_on, expires_on, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
        )
        .run(
          assetId,
          name,
          documentType,
          referenceUrl || null,
          issuedOn || null,
          expiresOn || null,
          notes || null,
          new Date().toISOString(),
        );
    },
    listDocuments(assetId) {
      return database
        .prepare("SELECT * FROM documents WHERE asset_id = ? ORDER BY name")
        .all(assetId);
    },
  };
}

module.exports = { createMaintenanceRepository };
