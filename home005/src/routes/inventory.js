const express = require("express");
const { audit } = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const {
  moneyToCents,
  optionalDate,
  positiveId,
  required,
  text,
} = require("../services/validation");

const PAGE_SIZE = 20;

function inventoryRoutes({ db }) {
  const router = express.Router();
  router.use(requireAuth);

  router.get("/", (req, res) => {
    const totals = db
      .prepare(
        `SELECT COUNT(*) AS item_count,
      COALESCE(SUM(purchase_price_cents), 0) AS purchase_total,
      COALESCE(SUM(replacement_value_cents), 0) AS replacement_total
      FROM items WHERE household_id = ?`,
      )
      .get(req.user.householdId);
    const rooms = db
      .prepare(
        `SELECT r.*, COUNT(i.id) AS item_count,
      COALESCE(SUM(i.replacement_value_cents), 0) AS replacement_total
      FROM rooms r LEFT JOIN items i ON i.room_id = r.id AND i.household_id = r.household_id
      WHERE r.household_id = ? GROUP BY r.id ORDER BY r.name`,
      )
      .all(req.user.householdId);
    const recent = db
      .prepare(
        "SELECT * FROM items WHERE household_id = ? ORDER BY updated_at DESC LIMIT 6",
      )
      .all(req.user.householdId);
    res.render("dashboard", {
      title: "Inventory overview",
      totals,
      rooms,
      recent,
    });
  });

  router.post("/rooms", requireRole("owner", "editor"), (req, res) => {
    try {
      const result = db
        .prepare(
          "INSERT INTO rooms (household_id, name, notes) VALUES (?, ?, ?)",
        )
        .run(
          req.user.householdId,
          required(req.body.name, "Room name", 100),
          text(req.body.notes),
        );
      audit(db, {
        householdId: req.user.householdId,
        userId: req.user.id,
        action: "room.created",
        entityType: "room",
        entityId: result.lastInsertRowid,
        ip: req.ip,
      });
      res.redirect("/");
    } catch (error) {
      res
        .status(400)
        .render("error", {
          title: "Room not saved",
          message:
            error.code === "SQLITE_CONSTRAINT_UNIQUE"
              ? "A room with that name already exists."
              : error.message,
        });
    }
  });

  router.post("/categories", requireRole("owner", "editor"), (req, res) => {
    try {
      const result = db
        .prepare("INSERT INTO categories (household_id, name) VALUES (?, ?)")
        .run(
          req.user.householdId,
          required(req.body.name, "Category name", 100),
        );
      audit(db, {
        householdId: req.user.householdId,
        userId: req.user.id,
        action: "category.created",
        entityType: "category",
        entityId: result.lastInsertRowid,
        ip: req.ip,
      });
      res.redirect("/items/new");
    } catch (error) {
      res
        .status(400)
        .render("error", {
          title: "Category not saved",
          message:
            error.code === "SQLITE_CONSTRAINT_UNIQUE"
              ? "That category already exists."
              : error.message,
        });
    }
  });

  router.get("/items", (req, res) => {
    const query = text(req.query.q, 100);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
    const where = `i.household_id = ? AND (? = '' OR i.name LIKE ? ESCAPE '\\' OR i.serial_number LIKE ? ESCAPE '\\' OR i.description LIKE ? ESCAPE '\\')`;
    const params = [req.user.householdId, query, pattern, pattern, pattern];
    const total = db
      .prepare(`SELECT COUNT(*) AS count FROM items i WHERE ${where}`)
      .get(...params).count;
    const items = db
      .prepare(
        `SELECT i.*, r.name AS room_name, c.name AS category_name
      FROM items i LEFT JOIN rooms r ON r.id = i.room_id LEFT JOIN categories c ON c.id = i.category_id
      WHERE ${where} ORDER BY i.updated_at DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, PAGE_SIZE, (page - 1) * PAGE_SIZE);
    res.render("items/index", {
      title: "All items",
      items,
      query,
      page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    });
  });

  function formOptions(householdId) {
    return {
      rooms: db
        .prepare(
          "SELECT id, name FROM rooms WHERE household_id = ? ORDER BY name",
        )
        .all(householdId),
      categories: db
        .prepare(
          "SELECT id, name FROM categories WHERE household_id = ? ORDER BY name",
        )
        .all(householdId),
    };
  }

  router.get("/items/new", requireRole("owner", "editor"), (req, res) => {
    res.render("items/form", {
      title: "Add item",
      item: {},
      error: null,
      ...formOptions(req.user.householdId),
    });
  });

  function itemInput(body) {
    return {
      name: required(body.name, "Item name", 200),
      description: text(body.description),
      serialNumber: text(body.serial_number, 200),
      roomId: positiveId(body.room_id, "Room"),
      categoryId: positiveId(body.category_id, "Category"),
      purchaseDate: optionalDate(body.purchase_date, "Purchase date"),
      purchasePrice: moneyToCents(body.purchase_price, "Purchase price"),
      replacementValue: moneyToCents(
        body.replacement_value,
        "Replacement value",
      ),
      warrantyExpires: optionalDate(body.warranty_expires_on, "Warranty date"),
      notes: text(body.notes),
    };
  }

  function assertRelatedOwnership(input, householdId) {
    if (
      input.roomId &&
      !db
        .prepare("SELECT 1 FROM rooms WHERE id = ? AND household_id = ?")
        .get(input.roomId, householdId)
    )
      throw new Error("Room is invalid.");
    if (
      input.categoryId &&
      !db
        .prepare("SELECT 1 FROM categories WHERE id = ? AND household_id = ?")
        .get(input.categoryId, householdId)
    )
      throw new Error("Category is invalid.");
  }

  router.post("/items", requireRole("owner", "editor"), (req, res) => {
    try {
      const input = itemInput(req.body);
      assertRelatedOwnership(input, req.user.householdId);
      const result = db
        .prepare(
          `INSERT INTO items (household_id, room_id, category_id, name, description, serial_number,
        purchase_date, purchase_price_cents, replacement_value_cents, warranty_expires_on, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          req.user.householdId,
          input.roomId,
          input.categoryId,
          input.name,
          input.description,
          input.serialNumber,
          input.purchaseDate,
          input.purchasePrice,
          input.replacementValue,
          input.warrantyExpires,
          input.notes,
        );
      audit(db, {
        householdId: req.user.householdId,
        userId: req.user.id,
        action: "item.created",
        entityType: "item",
        entityId: result.lastInsertRowid,
        ip: req.ip,
      });
      res.redirect(`/items/${result.lastInsertRowid}`);
    } catch (error) {
      res
        .status(400)
        .render("items/form", {
          title: "Add item",
          item: req.body,
          error: error.message,
          ...formOptions(req.user.householdId),
        });
    }
  });

  router.get("/items/:id", (req, res, next) => {
    const item = db
      .prepare(
        `SELECT i.*, r.name AS room_name, c.name AS category_name FROM items i
      LEFT JOIN rooms r ON r.id = i.room_id LEFT JOIN categories c ON c.id = i.category_id
      WHERE i.id = ? AND i.household_id = ?`,
      )
      .get(req.params.id, req.user.householdId);
    if (!item) return next();
    const attachments = db
      .prepare(
        "SELECT * FROM attachments WHERE item_id = ? AND household_id = ? ORDER BY created_at DESC",
      )
      .all(item.id, req.user.householdId);
    res.render("items/show", { title: item.name, item, attachments });
  });

  router.get(
    "/items/:id/edit",
    requireRole("owner", "editor"),
    (req, res, next) => {
      const item = db
        .prepare("SELECT * FROM items WHERE id = ? AND household_id = ?")
        .get(req.params.id, req.user.householdId);
      if (!item) return next();
      res.render("items/form", {
        title: "Edit item",
        item,
        error: null,
        ...formOptions(req.user.householdId),
      });
    },
  );

  router.post(
    "/items/:id",
    requireRole("owner", "editor"),
    (req, res, next) => {
      try {
        const input = itemInput(req.body);
        assertRelatedOwnership(input, req.user.householdId);
        const result = db
          .prepare(
            `UPDATE items SET room_id = ?, category_id = ?, name = ?, description = ?, serial_number = ?,
        purchase_date = ?, purchase_price_cents = ?, replacement_value_cents = ?, warranty_expires_on = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND household_id = ?`,
          )
          .run(
            input.roomId,
            input.categoryId,
            input.name,
            input.description,
            input.serialNumber,
            input.purchaseDate,
            input.purchasePrice,
            input.replacementValue,
            input.warrantyExpires,
            input.notes,
            req.params.id,
            req.user.householdId,
          );
        if (!result.changes) return next();
        audit(db, {
          householdId: req.user.householdId,
          userId: req.user.id,
          action: "item.updated",
          entityType: "item",
          entityId: Number(req.params.id),
          ip: req.ip,
        });
        res.redirect(`/items/${req.params.id}`);
      } catch (error) {
        res
          .status(400)
          .render("items/form", {
            title: "Edit item",
            item: { ...req.body, id: req.params.id },
            error: error.message,
            ...formOptions(req.user.householdId),
          });
      }
    },
  );

  return router;
}

module.exports = { inventoryRoutes };
