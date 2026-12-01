const ROLE_LEVEL = { viewer: 1, editor: 2, owner: 3 };
const STATUS_TRANSITIONS = {
  planning: new Set(["active", "on_hold"]),
  active: new Set(["on_hold", "completed"]),
  on_hold: new Set(["planning", "active"]),
  completed: new Set(["active"]),
};

function getProjectAccess(db, userId, projectId) {
  return db
    .prepare(
      `
    SELECT p.*, hm.role
    FROM projects p
    JOIN household_members hm ON hm.household_id = p.household_id
    WHERE p.id = ? AND hm.user_id = ?
  `,
    )
    .get(projectId, userId);
}

function hasRole(actualRole, requiredRole) {
  return Boolean(ROLE_LEVEL[actualRole] >= ROLE_LEVEL[requiredRole]);
}

function assertProjectRole(db, userId, projectId, requiredRole = "viewer") {
  const project = getProjectAccess(db, userId, projectId);
  if (!project)
    throw Object.assign(new Error("Project not found."), { status: 404 });
  if (!hasRole(project.role, requiredRole))
    throw Object.assign(
      new Error("You do not have permission for this action."),
      { status: 403 },
    );
  return project;
}

function canTransitionProject(from, to) {
  return from === to || Boolean(STATUS_TRANSITIONS[from]?.has(to));
}

function calculateProjectTotals(db, projectId) {
  const source = db
    .prepare(
      `
    SELECT
      p.base_budget_minor,
      COALESCE((SELECT SUM(amount_minor) FROM project_budget_adjustments WHERE project_id = p.id), 0) AS adjustments_minor,
      COALESCE((SELECT SUM(estimate_minor) FROM tasks WHERE project_id = p.id), 0) AS task_estimates_minor,
      COALESCE((SELECT SUM(actual_minor) FROM tasks WHERE project_id = p.id), 0) AS task_actual_minor,
      COALESCE((SELECT SUM(amount_minor) FROM purchases WHERE project_id = p.id AND status <> 'returned'), 0) AS purchases_minor
    FROM projects p WHERE p.id = ?
  `,
    )
    .get(projectId);
  if (!source) throw new Error("Project not found.");
  const revisedBudgetMinor =
    source.base_budget_minor + source.adjustments_minor;
  const actualMinor = source.task_actual_minor + source.purchases_minor;
  return {
    ...source,
    revised_budget_minor: revisedBudgetMinor,
    actual_minor: actualMinor,
    variance_minor: revisedBudgetMinor - actualMinor,
  };
}

function approveChangeOrder(db, changeOrderId, userId) {
  return db.transaction(() => {
    const order = db
      .prepare("SELECT * FROM change_orders WHERE id = ?")
      .get(changeOrderId);
    if (!order) throw new Error("Change order not found.");
    assertProjectRole(db, userId, order.project_id, "owner");
    if (order.status !== "proposed")
      throw new Error("Only proposed change orders can be approved.");
    db.prepare(
      "UPDATE change_orders SET status = 'approved', approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ?",
    ).run(userId, changeOrderId);
    db.prepare(
      "INSERT INTO project_budget_adjustments (project_id, change_order_id, amount_minor) VALUES (?, ?, ?)",
    ).run(order.project_id, order.id, order.budget_delta_minor);
    return calculateProjectTotals(db, order.project_id);
  })();
}

module.exports = {
  assertProjectRole,
  calculateProjectTotals,
  approveChangeOrder,
  canTransitionProject,
  getProjectAccess,
  hasRole,
};
