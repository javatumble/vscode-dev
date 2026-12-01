const crypto = require("node:crypto");
const express = require("express");
const multer = require("multer");
const { PantryRepository } = require("../repositories/pantryRepository");
const { InventoryService } = require("../services/inventoryService");
const { importCsv } = require("../services/importService");
const values = require("../utils/values");

function pantryRouter(db) {
  const router = express.Router();
  const repository = new PantryRepository(db);
  const inventoryService = new InventoryService(db);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 1024 * 1024, files: 1 },
  });
  const context = (req) => ({
    householdId: req.session.householdId,
    userId: req.session.userId,
  });

  router.get("/", (req, res) => {
    const householdId = req.session.householdId;
    res.render("dashboard", {
      title: "Overview",
      summary: repository.dashboard(householdId),
      expiring: repository.inventory(householdId, {
        status: "soon",
        limit: 6,
        offset: 0,
      }).rows,
      shopping: repository.shoppingList(householdId).slice(0, 6),
    });
  });

  router.get("/inventory", (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = 20;
    const filters = {
      q: String(req.query.q || "").slice(0, 80),
      status: ["soon", "expired"].includes(req.query.status)
        ? req.query.status
        : "",
      locationId: Number.parseInt(req.query.location, 10) || null,
      limit,
      offset: (page - 1) * limit,
    };
    const result = repository.inventory(req.session.householdId, filters);
    res.render("inventory", {
      title: "Inventory",
      ...result,
      filters,
      page,
      pages: Math.max(1, Math.ceil(result.total / limit)),
      products: repository.products(req.session.householdId),
      locations: repository.locations(req.session.householdId),
      units: values.UNITS,
    });
  });

  router.post("/products", (req, res) => {
    try {
      repository.createProduct({
        householdId: req.session.householdId,
        name: values.text(req.body.name, "Name"),
        category: values.optionalText(req.body.category, 80) || "Other",
        unit: values.unit(req.body.unit),
        lowStockMilli: req.body.lowStock
          ? values.quantityToMilli(req.body.lowStock, "Low-stock threshold")
          : 0,
      });
      res.redirect("/inventory?notice=Product+added");
    } catch (error) {
      res
        .status(422)
        .render("error", {
          title: "Could not add product",
          message: error.message,
        });
    }
  });

  router.post("/restock", (req, res) => {
    try {
      const bestBeforeDate = values.date(
        req.body.bestBeforeDate,
        "Best-before date",
      );
      const useByDate = values.date(req.body.useByDate, "Use-by date");
      if (bestBeforeDate && useByDate && useByDate < bestBeforeDate)
        throw new Error("Use-by date cannot be before best-before date");
      inventoryService.restock({
        ...context(req),
        idempotencyKey: values.text(req.body.idempotencyKey, "Request key"),
        productId: Number(req.body.productId),
        locationId: Number(req.body.locationId),
        quantityMilli: values.quantityToMilli(req.body.quantity),
        purchaseDate: values.date(req.body.purchaseDate, "Purchase date"),
        bestBeforeDate,
        useByDate,
        priceCents: values.moneyToCents(req.body.price),
        note: values.optionalText(req.body.note),
      });
      res.redirect("/inventory?notice=Stock+added");
    } catch (error) {
      res
        .status(422)
        .render("error", {
          title: "Could not restock",
          message: error.message,
        });
    }
  });

  router.post("/products/:productId/action", (req, res) => {
    try {
      inventoryService.mutate({
        ...context(req),
        idempotencyKey: values.text(req.body.idempotencyKey, "Request key"),
        productId: Number(req.params.productId),
        batchId: req.body.batchId ? Number(req.body.batchId) : null,
        quantityMilli: values.quantityToMilli(req.body.quantity),
        type: req.body.type,
        adjustmentDirection: req.body.adjustmentDirection,
        note: values.optionalText(req.body.note),
      });
      res.redirect("/inventory?notice=Inventory+updated");
    } catch (error) {
      res
        .status(422)
        .render("error", {
          title: "Could not update inventory",
          message: error.message,
        });
    }
  });

  router.get("/import", (req, res) =>
    res.render("import", { title: "Import CSV" }),
  );
  router.post("/import", upload.single("csv"), (req, res) => {
    try {
      if (!req.file) throw new Error("Choose a CSV file");
      const count = importCsv(
        db,
        { ...context(req), importId: crypto.randomUUID() },
        req.file.buffer.toString("utf8"),
      );
      res.redirect(
        `/inventory?notice=${encodeURIComponent(`${count} batches imported`)}`,
      );
    } catch (error) {
      res
        .status(422)
        .render("import", { title: "Import CSV", error: error.message });
    }
  });

  router.get("/shopping-list", (req, res) =>
    res.render("shopping", {
      title: "Shopping list",
      rows: repository.shoppingList(req.session.householdId),
    }),
  );
  router.get("/waste", (req, res) =>
    res.render("waste", {
      title: "Waste report",
      rows: repository.wasteByMonth(req.session.householdId),
    }),
  );
  router.get("/history", (req, res) =>
    res.render("history", {
      title: "Event history",
      rows: repository.events(req.session.householdId),
    }),
  );

  router.get("/export/inventory.json", (req, res) => {
    const rows = repository
      .exportRows(req.session.householdId)
      .map((row) => ({
        ...row,
        quantity: row.quantity_milli / 1000,
        price: row.price_cents / 100,
        quantity_milli: undefined,
        price_cents: undefined,
      }));
    res
      .attachment("pantry-inventory.json")
      .json({ exportedAt: new Date().toISOString(), inventory: rows });
  });

  router.get("/export/inventory.csv", (req, res) => {
    const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const header = [
      "name",
      "category",
      "unit",
      "location",
      "quantity",
      "purchase_date",
      "best_before_date",
      "use_by_date",
      "price",
    ];
    const lines = repository
      .exportRows(req.session.householdId)
      .map((row) =>
        [
          row.name,
          row.category,
          row.unit,
          row.location,
          row.quantity_milli / 1000,
          row.purchase_date,
          row.best_before_date,
          row.use_by_date,
          (row.price_cents / 100).toFixed(2),
        ]
          .map(escape)
          .join(","),
      );
    res
      .type("text/csv")
      .attachment("pantry-inventory.csv")
      .send(`${header.join(",")}\n${lines.join("\n")}\n`);
  });
  return router;
}

module.exports = { pantryRouter };
