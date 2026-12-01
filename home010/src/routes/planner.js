const express = require("express");
const { requireAuth, requireEditor } = require("../middleware/auth");
const planner = require("../services/planner-service");
const { audit } = require("../services/audit-service");

function csvCell(value) {
  let text = value == null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function createPlannerRouter(db) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/", (req, res) =>
    res.render("dashboard", {
      title: "Readiness overview",
      ...planner.getDashboard(db, req.user.householdId),
    }),
  );
  router.get("/plan", (req, res) => {
    const kind = Object.hasOwn(planner.KINDS, req.query.kind)
      ? req.query.kind
      : "";
    const query = String(req.query.q || "").slice(0, 100);
    res.render("plan", {
      title: "Household plan",
      kinds: planner.KINDS,
      kind,
      query,
      entries: planner.listEntries(db, req.user.householdId, { kind, query }),
    });
  });
  router.post("/plan", requireEditor, (req, res, next) => {
    try {
      planner.createEntry(
        db,
        { userId: req.user.id, householdId: req.user.householdId },
        req.body,
      );
      res.redirect(`/plan?kind=${encodeURIComponent(req.body.kind)}`);
    } catch (error) {
      next(error);
    }
  });
  router.get("/supplies", (req, res) => {
    const items = db
      .prepare(
        "SELECT * FROM supply_items WHERE household_id = ? ORDER BY kit_name, name",
      )
      .all(req.user.householdId);
    res.render("supplies", { title: "Supply kits", items });
  });
  router.post("/supplies", requireEditor, (req, res, next) => {
    try {
      planner.addSupply(
        db,
        { userId: req.user.id, householdId: req.user.householdId },
        req.body,
      );
      res.redirect("/supplies");
    } catch (error) {
      next(error);
    }
  });
  router.get("/drills", (req, res) => {
    const drills = db
      .prepare(
        "SELECT * FROM drills WHERE household_id = ? ORDER BY occurred_on DESC",
      )
      .all(req.user.householdId);
    res.render("drills", { title: "Practice drills", drills });
  });
  router.post("/drills", requireEditor, (req, res, next) => {
    try {
      planner.addDrill(
        db,
        { userId: req.user.id, householdId: req.user.householdId },
        req.body,
      );
      res.redirect("/drills");
    } catch (error) {
      next(error);
    }
  });
  router.post("/delete/:table/:id", requireEditor, (req, res) => {
    planner.removeItem(
      db,
      { userId: req.user.id, householdId: req.user.householdId },
      req.params.table,
      req.params.id,
    );
    res.redirect(req.get("referer") || "/");
  });
  router.get("/print", (req, res) => {
    const data = planner.getExport(db, req.user.householdId, false);
    res.render("print", {
      title: "Offline emergency plan",
      data,
      kinds: planner.KINDS,
    });
  });
  router.get("/export", (req, res) =>
    res.render("export", { title: "Export plan" }),
  );
  router.post("/export", (req, res) => {
    const includeSensitive =
      req.body.include_sensitive === "yes" &&
      req.body.confirm_sensitive === "INCLUDE";
    const data = planner.getExport(db, req.user.householdId, includeSensitive);
    audit(
      db,
      { userId: req.user.id, householdId: req.user.householdId },
      "export",
      "household",
      req.user.householdId,
      { format: req.body.format, includeSensitive },
    );
    if (req.body.format === "csv") {
      const rows = [
        ["type", "category", "scenario", "title", "details", "sensitive"],
      ];
      data.entries.forEach((item) =>
        rows.push([
          "entry",
          item.kind,
          item.scenario,
          item.title,
          item.details,
          item.sensitive,
        ]),
      );
      data.supplies.forEach((item) =>
        rows.push([
          "supply",
          item.kit_name,
          item.scenario,
          item.name,
          `${item.quantity} ${item.unit}; target ${item.target_quantity}; expires ${item.expiration_date || "n/a"}`,
          item.sensitive,
        ]),
      );
      data.drills.forEach((item) =>
        rows.push([
          "drill",
          "history",
          item.scenario,
          item.occurred_on,
          item.notes,
          0,
        ]),
      );
      res
        .attachment("emergency-plan.csv")
        .type("text/csv")
        .send(rows.map((row) => row.map(csvCell).join(",")).join("\r\n"));
    } else {
      res.attachment("emergency-plan.json").json(data);
    }
  });
  return router;
}

module.exports = { createPlannerRouter };
