const express = require("express");
const { requireAuth } = require("../middleware/auth");

function reportData(db, householdId, roomId = null) {
  const roomClause = roomId ? " AND i.room_id = ?" : "";
  const params = roomId ? [householdId, roomId] : [householdId];
  const items = db
    .prepare(
      `SELECT i.*, r.name AS room_name, c.name AS category_name,
    (SELECT COUNT(*) FROM attachments a WHERE a.item_id = i.id) AS evidence_count
    FROM items i LEFT JOIN rooms r ON r.id = i.room_id LEFT JOIN categories c ON c.id = i.category_id
    WHERE i.household_id = ?${roomClause} ORDER BY r.name, i.name`,
    )
    .all(...params);
  const totals = db
    .prepare(
      `SELECT COUNT(*) AS item_count, COALESCE(SUM(i.purchase_price_cents), 0) AS purchase_total,
    COALESCE(SUM(i.replacement_value_cents), 0) AS replacement_total FROM items i WHERE i.household_id = ?${roomClause}`,
    )
    .get(...params);
  const categories = db
    .prepare(
      `SELECT COALESCE(c.name, 'Uncategorized') AS name, COUNT(*) AS item_count,
    COALESCE(SUM(i.replacement_value_cents), 0) AS replacement_total FROM items i
    LEFT JOIN categories c ON c.id = i.category_id WHERE i.household_id = ?${roomClause}
    GROUP BY c.id ORDER BY replacement_total DESC`,
    )
    .all(...params);
  return { items, totals, categories };
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function reportRoutes({ db }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/reports", (req, res) => {
    res.render("reports/index", {
      title: "Insurance reports",
      report: reportData(db, req.user.householdId),
    });
  });

  router.get("/reports/rooms/:id", (req, res, next) => {
    const room = db
      .prepare("SELECT * FROM rooms WHERE id = ? AND household_id = ?")
      .get(req.params.id, req.user.householdId);
    if (!room) return next();
    res.render("reports/index", {
      title: `${room.name} report`,
      report: reportData(db, req.user.householdId, room.id),
    });
  });

  router.get("/warranties", (req, res) => {
    const items = db
      .prepare(
        `SELECT i.*, r.name AS room_name FROM items i LEFT JOIN rooms r ON r.id = i.room_id
      WHERE i.household_id = ? AND i.warranty_expires_on IS NOT NULL
      ORDER BY i.warranty_expires_on, i.name`,
      )
      .all(req.user.householdId);
    res.render("warranties", {
      title: "Warranty dates",
      items,
      today: new Date().toISOString().slice(0, 10),
    });
  });

  router.get("/exports/inventory.json", (req, res) => {
    const report = reportData(db, req.user.householdId);
    res.set({
      "Content-Disposition": 'attachment; filename="home-inventory.json"',
      "Cache-Control": "private, no-store",
    });
    res.json({
      exportedAt: new Date().toISOString(),
      household: req.user.householdName,
      ...report,
    });
  });

  router.get("/exports/inventory.csv", (req, res) => {
    const { items } = reportData(db, req.user.householdId);
    const headings = [
      "Name",
      "Room",
      "Category",
      "Serial number",
      "Purchase date",
      "Purchase price",
      "Replacement value",
      "Warranty expires",
      "Evidence count",
      "Notes",
    ];
    const rows = items.map((item) => [
      item.name,
      item.room_name,
      item.category_name,
      item.serial_number,
      item.purchase_date,
      item.purchase_price_cents == null
        ? ""
        : (item.purchase_price_cents / 100).toFixed(2),
      item.replacement_value_cents == null
        ? ""
        : (item.replacement_value_cents / 100).toFixed(2),
      item.warranty_expires_on,
      item.evidence_count,
      item.notes,
    ]);
    const csv = `\uFEFF${[headings, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="home-inventory.csv"',
      "Cache-Control": "private, no-store",
    });
    res.send(csv);
  });

  return router;
}

module.exports = { reportData, reportRoutes };
