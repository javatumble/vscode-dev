const { z } = require("zod");
const { audit } = require("./audit-service");

const KINDS = {
  member: "Household members",
  contact: "Emergency contacts",
  location: "Meeting locations",
  checklist: "Evacuation checklists",
  utility: "Utility shutoffs",
  document: "Document references",
  pet: "Pet needs",
  accessibility: "Accessibility needs",
};

const entrySchema = z.object({
  kind: z.enum(Object.keys(KINDS)),
  scenario: z.string().trim().min(1).max(80).default("All hazards"),
  title: z.string().trim().min(1).max(160),
  details: z.string().trim().max(4000).default(""),
  sensitive: z.coerce.boolean().default(false),
  completed: z.coerce.boolean().default(false),
});

const supplySchema = z.object({
  kit_name: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  quantity: z.coerce.number().min(0).max(100000),
  unit: z.string().trim().min(1).max(30),
  target_quantity: z.coerce.number().min(0).max(100000),
  expiration_date: z
    .string()
    .trim()
    .regex(/^$|^\d{4}-\d{2}-\d{2}$/),
  scenario: z.string().trim().min(1).max(80),
  sensitive: z.coerce.boolean().default(false),
});

const drillSchema = z.object({
  scenario: z.string().trim().min(1).max(80),
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  duration_minutes: z.union([
    z.literal(""),
    z.coerce.number().int().min(0).max(1440),
  ]),
  participants: z.string().trim().max(1000),
  notes: z.string().trim().max(4000),
  sensitive: z.coerce.boolean().default(false),
});

function listEntries(db, householdId, { kind, query = "" } = {}) {
  const clauses = ["household_id = ?"];
  const values = [householdId];
  if (kind) {
    clauses.push("kind = ?");
    values.push(kind);
  }
  if (query) {
    clauses.push(
      "(title LIKE ? ESCAPE '\\' OR details LIKE ? ESCAPE '\\' OR scenario LIKE ? ESCAPE '\\')",
    );
    const escaped = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
    values.push(escaped, escaped, escaped);
  }
  return db
    .prepare(
      `SELECT * FROM plan_entries WHERE ${clauses.join(" AND ")} ORDER BY kind, title`,
    )
    .all(...values);
}

function createEntry(db, context, input) {
  const value = entrySchema.parse(input);
  const result = db
    .prepare(
      `INSERT INTO plan_entries
    (household_id, kind, scenario, title, details, sensitive, completed) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      context.householdId,
      value.kind,
      value.scenario,
      value.title,
      value.details,
      Number(value.sensitive),
      Number(value.completed),
    );
  audit(db, context, "create", "plan_entry", result.lastInsertRowid, {
    kind: value.kind,
  });
  return result.lastInsertRowid;
}

function addSupply(db, context, input) {
  const value = supplySchema.parse(input);
  const result = db
    .prepare(
      `INSERT INTO supply_items
    (household_id, kit_name, name, quantity, unit, target_quantity, expiration_date, scenario, sensitive)
    VALUES (?, ?, ?, ?, ?, ?, NULLIF(?, ''), ?, ?)`,
    )
    .run(
      context.householdId,
      value.kit_name,
      value.name,
      value.quantity,
      value.unit,
      value.target_quantity,
      value.expiration_date,
      value.scenario,
      Number(value.sensitive),
    );
  audit(db, context, "create", "supply_item", result.lastInsertRowid);
  return result.lastInsertRowid;
}

function addDrill(db, context, input) {
  const value = drillSchema.parse(input);
  const result = db
    .prepare(
      `INSERT INTO drills
    (household_id, scenario, occurred_on, duration_minutes, participants, notes, sensitive) VALUES (?, ?, ?, NULLIF(?, ''), ?, ?, ?)`,
    )
    .run(
      context.householdId,
      value.scenario,
      value.occurred_on,
      value.duration_minutes,
      value.participants,
      value.notes,
      Number(value.sensitive),
    );
  audit(db, context, "create", "drill", result.lastInsertRowid);
  return result.lastInsertRowid;
}

function removeItem(db, context, table, id) {
  const allowed = {
    entry: "plan_entries",
    supply: "supply_items",
    drill: "drills",
  };
  if (!allowed[table]) return false;
  const result = db
    .prepare(`DELETE FROM ${allowed[table]} WHERE id = ? AND household_id = ?`)
    .run(id, context.householdId);
  if (result.changes) audit(db, context, "delete", table, Number(id));
  return result.changes === 1;
}

function getDashboard(db, householdId) {
  const entries = db
    .prepare(
      `SELECT scenario,
    SUM(CASE WHEN kind = 'checklist' THEN 1 ELSE 0 END) checklist_total,
    SUM(CASE WHEN kind = 'checklist' AND completed = 1 THEN 1 ELSE 0 END) checklist_done
    FROM plan_entries WHERE household_id = ? GROUP BY scenario`,
    )
    .all(householdId);
  const supplies = db
    .prepare(
      `SELECT scenario, COUNT(*) supply_total,
    SUM(CASE WHEN quantity >= target_quantity THEN 1 ELSE 0 END) supply_ready
    FROM supply_items WHERE household_id = ? GROUP BY scenario`,
    )
    .all(householdId);
  const scenarios = new Map();
  for (const row of [...entries, ...supplies]) {
    const current = scenarios.get(row.scenario) || {
      scenario: row.scenario,
      checklist_total: 0,
      checklist_done: 0,
      supply_total: 0,
      supply_ready: 0,
    };
    Object.assign(
      current,
      Object.fromEntries(
        Object.entries(row).filter(([, value]) => value !== null),
      ),
    );
    scenarios.set(row.scenario, current);
  }
  for (const row of scenarios.values()) {
    const total = row.checklist_total + row.supply_total;
    row.percent = total
      ? Math.round(((row.checklist_done + row.supply_ready) / total) * 100)
      : 0;
  }
  const expiring = db
    .prepare(
      `SELECT * FROM supply_items WHERE household_id = ? AND expiration_date IS NOT NULL
    AND date(expiration_date) <= date('now', '+60 days') ORDER BY expiration_date`,
    )
    .all(householdId);
  const drills = db
    .prepare(
      "SELECT * FROM drills WHERE household_id = ? ORDER BY occurred_on DESC LIMIT 10",
    )
    .all(householdId);
  return { scenarios: [...scenarios.values()], expiring, drills };
}

function getExport(db, householdId, includeSensitive = false) {
  const sensitiveClause = includeSensitive ? "" : " AND sensitive = 0";
  return {
    generatedAt: new Date().toISOString(),
    includesSensitive: includeSensitive,
    entries: db
      .prepare(
        `SELECT kind, scenario, title, details, completed, sensitive FROM plan_entries WHERE household_id = ?${sensitiveClause}`,
      )
      .all(householdId),
    supplies: db
      .prepare(
        `SELECT kit_name, name, quantity, unit, target_quantity, expiration_date, scenario, sensitive FROM supply_items WHERE household_id = ?${sensitiveClause}`,
      )
      .all(householdId),
    drills: db
      .prepare(
        `SELECT scenario, occurred_on, duration_minutes, participants, notes, sensitive
      FROM drills WHERE household_id = ?${sensitiveClause}`,
      )
      .all(householdId),
  };
}

module.exports = {
  KINDS,
  listEntries,
  createEntry,
  addSupply,
  addDrill,
  removeItem,
  getDashboard,
  getExport,
};
