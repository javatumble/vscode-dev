const express = require("express");
const { stringify } = require("csv-stringify/sync");
const { z } = require("zod");
const { addDependency } = require("../services/dependencies");
const { parseMoney } = require("../services/money");
const {
  approveChangeOrder,
  calculateProjectTotals,
  canTransitionProject,
} = require("../services/projects");
const { requireAuth, requireProjectRole } = require("../middleware/security");

const router = express.Router();
router.use(requireAuth);

const id = z.coerce.number().int().positive();
const text = (max = 200) => z.string().trim().min(1).max(max);
const optionalText = (max = 500) => z.string().trim().max(max).default("");
const optionalDate = z
  .union([z.literal(""), z.string().date()])
  .transform((value) => value || null);
const statuses = ["backlog", "ready", "in_progress", "blocked", "done"];

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (!result.success)
    throw Object.assign(new Error(result.error.issues[0].message), {
      status: 400,
    });
  return result.data;
}

function redirectWith(res, projectId, message) {
  res.redirect(`/projects/${projectId}?notice=${encodeURIComponent(message)}`);
}

function parseNonnegativeMoney(value) {
  const amount = parseMoney(value);
  if (amount < 0)
    throw Object.assign(new Error("Amount cannot be negative."), {
      status: 400,
    });
  return amount;
}

router.get("/", (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const query = String(req.query.q || "")
    .trim()
    .slice(0, 100);
  const pageSize = 8;
  const pattern = `%${query}%`;
  const db = req.app.locals.db;
  const count = db
    .prepare(
      `SELECT COUNT(*) AS count FROM projects p JOIN household_members hm ON hm.household_id = p.household_id WHERE hm.user_id = ? AND (p.name LIKE ? OR p.description LIKE ?)`,
    )
    .get(req.session.userId, pattern, pattern).count;
  const projects = db
    .prepare(
      `
    SELECT p.*, hm.role,
      (SELECT COUNT(*) FROM tasks WHERE project_id = p.id) AS task_count,
      (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status = 'done') AS done_count,
      (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND due_date < date('now') AND status <> 'done') AS overdue_count
    FROM projects p JOIN household_members hm ON hm.household_id = p.household_id
    WHERE hm.user_id = ? AND (p.name LIKE ? OR p.description LIKE ?)
    ORDER BY p.created_at DESC LIMIT ? OFFSET ?
  `,
    )
    .all(req.session.userId, pattern, pattern, pageSize, (page - 1) * pageSize);
  for (const project of projects)
    project.totals = calculateProjectTotals(db, project.id);
  const households = db
    .prepare(
      "SELECT h.id, h.name FROM households h JOIN household_members hm ON hm.household_id = h.id WHERE hm.user_id = ? AND hm.role IN ('owner', 'editor') ORDER BY h.name",
    )
    .all(req.session.userId);
  res.render("dashboard", {
    title: "Projects",
    projects,
    households,
    query,
    page,
    pages: Math.max(1, Math.ceil(count / pageSize)),
  });
});

router.post("/projects", (req, res) => {
  const data = parse(
    z.object({
      householdId: id,
      name: text(120),
      description: optionalText(1000),
      budget: z.string(),
      targetDate: optionalDate,
    }),
    req.body,
  );
  const membership = req.app.locals.db
    .prepare(
      "SELECT 1 FROM household_members WHERE household_id = ? AND user_id = ? AND role IN ('owner', 'editor')",
    )
    .get(data.householdId, req.session.userId);
  if (!membership)
    throw Object.assign(
      new Error("You cannot create projects for this household."),
      { status: 403 },
    );
  const result = req.app.locals.db
    .prepare(
      "INSERT INTO projects (household_id, name, description, base_budget_minor, target_date) VALUES (?, ?, ?, ?, ?)",
    )
    .run(
      data.householdId,
      data.name,
      data.description,
      parseNonnegativeMoney(data.budget),
      data.targetDate,
    );
  res.redirect(`/projects/${result.lastInsertRowid}`);
});

router.get("/projects/:projectId", requireProjectRole(), (req, res) => {
  const db = req.app.locals.db;
  const projectId = req.project.id;
  const tasks = db
    .prepare(
      `SELECT t.*, p.name AS phase_name, GROUP_CONCAT(td.depends_on_task_id) AS dependency_ids FROM tasks t LEFT JOIN phases p ON p.id = t.phase_id LEFT JOIN task_dependencies td ON td.task_id = t.id WHERE t.project_id = ? GROUP BY t.id ORDER BY t.due_date IS NULL, t.due_date, t.id`,
    )
    .all(projectId);
  const contractors = db
    .prepare("SELECT * FROM contractors WHERE project_id = ? ORDER BY name")
    .all(projectId);
  const contacts = db
    .prepare(
      `SELECT cc.*, c.name AS contractor_name FROM contractor_contacts cc JOIN contractors c ON c.id = cc.contractor_id WHERE c.project_id = ? ORDER BY cc.contacted_at DESC, cc.id DESC LIMIT 20`,
    )
    .all(projectId);
  const quotes = db
    .prepare(
      `SELECT q.*, c.name AS contractor_name FROM quotes q JOIN contractors c ON c.id = q.contractor_id WHERE q.project_id = ? ORDER BY q.created_at DESC`,
    )
    .all(projectId);
  const purchases = db
    .prepare(
      "SELECT * FROM purchases WHERE project_id = ? ORDER BY created_at DESC",
    )
    .all(projectId);
  const decisions = db
    .prepare(
      "SELECT * FROM decisions WHERE project_id = ? ORDER BY decided_on DESC, id DESC",
    )
    .all(projectId);
  const changeOrders = db
    .prepare(
      "SELECT * FROM change_orders WHERE project_id = ? ORDER BY created_at DESC",
    )
    .all(projectId);
  const notes = db
    .prepare(
      "SELECT * FROM notes WHERE project_id = ? ORDER BY created_at DESC",
    )
    .all(projectId);
  const phases = db
    .prepare("SELECT * FROM phases WHERE project_id = ? ORDER BY position, id")
    .all(projectId);
  res.render("project", {
    title: req.project.name,
    project: req.project,
    tasks,
    contractors,
    contacts,
    quotes,
    purchases,
    decisions,
    changeOrders,
    notes,
    phases,
    totals: calculateProjectTotals(db, projectId),
    notice: req.query.notice || "",
  });
});

router.post(
  "/projects/:projectId/status",
  requireProjectRole("editor"),
  (req, res) => {
    const status = parse(
      z.enum(["planning", "active", "on_hold", "completed"]),
      req.body.status,
    );
    if (!canTransitionProject(req.project.status, status))
      throw Object.assign(
        new Error(
          `Cannot move a project from ${req.project.status} to ${status}.`,
        ),
        { status: 400 },
      );
    req.app.locals.db
      .prepare("UPDATE projects SET status = ? WHERE id = ?")
      .run(status, req.project.id);
    redirectWith(res, req.project.id, "Project status updated.");
  },
);

router.post(
  "/projects/:projectId/tasks",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(
      z.object({
        title: text(160),
        description: optionalText(1000),
        phaseId: z.union([z.literal(""), id]).transform((v) => v || null),
        estimate: z.string(),
        dueDate: optionalDate,
        assignee: optionalText(120),
      }),
      req.body,
    );
    if (
      data.phaseId &&
      !req.app.locals.db
        .prepare("SELECT 1 FROM phases WHERE id = ? AND project_id = ?")
        .get(data.phaseId, req.project.id)
    )
      throw Object.assign(new Error("Phase does not belong to this project."), {
        status: 400,
      });
    req.app.locals.db
      .prepare(
        "INSERT INTO tasks (project_id, phase_id, title, description, estimate_minor, due_date, assignee) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        req.project.id,
        data.phaseId,
        data.title,
        data.description,
        parseNonnegativeMoney(data.estimate),
        data.dueDate,
        data.assignee,
      );
    redirectWith(res, req.project.id, "Task added.");
  },
);

router.post(
  "/projects/:projectId/tasks/:taskId/status",
  requireProjectRole("editor"),
  (req, res) => {
    const taskId = parse(id, req.params.taskId);
    const status = parse(z.enum(statuses), req.body.status);
    const changed = req.app.locals.db
      .prepare("UPDATE tasks SET status = ? WHERE id = ? AND project_id = ?")
      .run(status, taskId, req.project.id);
    if (!changed.changes)
      throw Object.assign(new Error("Task not found."), { status: 404 });
    redirectWith(res, req.project.id, "Task moved.");
  },
);

router.post(
  "/projects/:projectId/dependencies",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(z.object({ taskId: id, dependsOnTaskId: id }), req.body);
    addDependency(
      req.app.locals.db,
      req.project.id,
      data.taskId,
      data.dependsOnTaskId,
    );
    redirectWith(res, req.project.id, "Dependency added.");
  },
);

router.post(
  "/projects/:projectId/purchases",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(
      z.object({
        item: text(160),
        vendor: optionalText(120),
        amount: z.string(),
        status: z.enum(["planned", "ordered", "received", "returned"]),
        purchasedOn: optionalDate,
      }),
      req.body,
    );
    req.app.locals.db
      .prepare(
        "INSERT INTO purchases (project_id, item, vendor, amount_minor, status, purchased_on) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        req.project.id,
        data.item,
        data.vendor,
        parseNonnegativeMoney(data.amount),
        data.status,
        data.purchasedOn,
      );
    redirectWith(res, req.project.id, "Purchase added.");
  },
);

router.post(
  "/projects/:projectId/contractors",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(
      z.object({
        name: text(120),
        trade: optionalText(120),
        email: optionalText(254),
        phone: optionalText(40),
      }),
      req.body,
    );
    req.app.locals.db
      .prepare(
        "INSERT INTO contractors (project_id, name, trade, email, phone) VALUES (?, ?, ?, ?, ?)",
      )
      .run(req.project.id, data.name, data.trade, data.email, data.phone);
    redirectWith(res, req.project.id, "Contractor added.");
  },
);

router.post(
  "/projects/:projectId/contacts",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(
      z.object({
        contractorId: id,
        contactedAt: z.string().date(),
        method: z.enum(["email", "phone", "text", "meeting"]),
        summary: text(1000),
      }),
      req.body,
    );
    const contractor = req.app.locals.db
      .prepare("SELECT 1 FROM contractors WHERE id = ? AND project_id = ?")
      .get(data.contractorId, req.project.id);
    if (!contractor)
      throw Object.assign(new Error("Contractor not found."), { status: 404 });
    req.app.locals.db
      .prepare(
        "INSERT INTO contractor_contacts (contractor_id, contacted_at, method, summary, created_by) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        data.contractorId,
        data.contactedAt,
        data.method,
        data.summary,
        req.session.userId,
      );
    redirectWith(res, req.project.id, "Contact recorded.");
  },
);

router.post(
  "/projects/:projectId/quotes",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(
      z.object({
        contractorId: id,
        description: text(500),
        amount: z.string(),
        status: z.enum(["pending", "accepted", "declined"]),
        quotedOn: optionalDate,
      }),
      req.body,
    );
    const contractor = req.app.locals.db
      .prepare("SELECT 1 FROM contractors WHERE id = ? AND project_id = ?")
      .get(data.contractorId, req.project.id);
    if (!contractor)
      throw Object.assign(new Error("Contractor not found."), { status: 404 });
    req.app.locals.db
      .prepare(
        "INSERT INTO quotes (project_id, contractor_id, description, amount_minor, status, quoted_on) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        req.project.id,
        data.contractorId,
        data.description,
        parseNonnegativeMoney(data.amount),
        data.status,
        data.quotedOn,
      );
    redirectWith(res, req.project.id, "Quote added.");
  },
);

router.post(
  "/projects/:projectId/decisions",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(
      z.object({
        title: text(160),
        outcome: text(1000),
        rationale: optionalText(1500),
        decidedOn: z.string().date(),
      }),
      req.body,
    );
    req.app.locals.db
      .prepare(
        "INSERT INTO decisions (project_id, title, outcome, rationale, decided_on, created_by) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        req.project.id,
        data.title,
        data.outcome,
        data.rationale,
        data.decidedOn,
        req.session.userId,
      );
    redirectWith(res, req.project.id, "Decision logged.");
  },
);

router.post(
  "/projects/:projectId/change-orders",
  requireProjectRole("editor"),
  (req, res) => {
    const data = parse(
      z.object({
        title: text(160),
        scopeChange: text(1500),
        budgetDelta: z.string(),
      }),
      req.body,
    );
    req.app.locals.db
      .prepare(
        "INSERT INTO change_orders (project_id, title, scope_change, budget_delta_minor) VALUES (?, ?, ?, ?)",
      )
      .run(
        req.project.id,
        data.title,
        data.scopeChange,
        parseMoney(data.budgetDelta),
      );
    redirectWith(res, req.project.id, "Change order proposed.");
  },
);

router.post(
  "/projects/:projectId/change-orders/:changeOrderId/approve",
  requireProjectRole("owner"),
  (req, res) => {
    approveChangeOrder(
      req.app.locals.db,
      parse(id, req.params.changeOrderId),
      req.session.userId,
    );
    redirectWith(
      res,
      req.project.id,
      "Change order approved and budget revised.",
    );
  },
);

router.post(
  "/projects/:projectId/notes",
  requireProjectRole("editor"),
  (req, res) => {
    const body = parse(text(3000), req.body.body);
    req.app.locals.db
      .prepare(
        "INSERT INTO notes (project_id, body, created_by) VALUES (?, ?, ?)",
      )
      .run(req.project.id, body, req.session.userId);
    redirectWith(res, req.project.id, "Note added.");
  },
);

router.get(
  "/projects/:projectId/export.csv",
  requireProjectRole(),
  (req, res) => {
    const db = req.app.locals.db;
    const rows = [["Type", "Name", "Status", "Amount", "Date", "Details"]];
    for (const task of db
      .prepare("SELECT * FROM tasks WHERE project_id = ? ORDER BY id")
      .all(req.project.id))
      rows.push([
        "Task",
        task.title,
        task.status,
        task.actual_minor,
        task.due_date || "",
        task.assignee,
      ]);
    for (const purchase of db
      .prepare("SELECT * FROM purchases WHERE project_id = ? ORDER BY id")
      .all(req.project.id))
      rows.push([
        "Purchase",
        purchase.item,
        purchase.status,
        purchase.amount_minor,
        purchase.purchased_on || "",
        purchase.vendor,
      ]);
    for (const order of db
      .prepare("SELECT * FROM change_orders WHERE project_id = ? ORDER BY id")
      .all(req.project.id))
      rows.push([
        "Change order",
        order.title,
        order.status,
        order.budget_delta_minor,
        order.approved_at || "",
        order.scope_change,
      ]);
    res
      .attachment(
        `${req.project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-export.csv`,
      )
      .type("text/csv")
      .send(stringify(rows));
  },
);

router.get("/projects/:projectId/report", requireProjectRole(), (req, res) => {
  const db = req.app.locals.db;
  res.render("report", {
    title: `${req.project.name} report`,
    project: req.project,
    totals: calculateProjectTotals(db, req.project.id),
    tasks: db
      .prepare("SELECT * FROM tasks WHERE project_id = ? ORDER BY due_date")
      .all(req.project.id),
    purchases: db
      .prepare(
        "SELECT * FROM purchases WHERE project_id = ? ORDER BY created_at",
      )
      .all(req.project.id),
    decisions: db
      .prepare(
        "SELECT * FROM decisions WHERE project_id = ? ORDER BY decided_on",
      )
      .all(req.project.id),
    changeOrders: db
      .prepare(
        "SELECT * FROM change_orders WHERE project_id = ? ORDER BY created_at",
      )
      .all(req.project.id),
  });
});

module.exports = router;
