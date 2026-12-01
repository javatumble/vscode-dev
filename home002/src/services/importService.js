const { parse } = require("csv-parse/sync");
const { PantryRepository } = require("../repositories/pantryRepository");
const { InventoryService } = require("./inventoryService");
const values = require("../utils/values");

function importCsv(db, context, csv) {
  const rows = parse(csv, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  });
  if (rows.length > 500) throw new Error("Import is limited to 500 rows");
  return db
    .transaction(() => {
      const pantry = new PantryRepository(db);
      const inventory = new InventoryService(db);
      const locations = new Map(
        pantry
          .locations(context.householdId)
          .map((location) => [location.name.toLowerCase(), location.id]),
      );
      for (const [index, row] of rows.entries()) {
        const unit = values.unit(row.unit);
        const locationId = locations.get(
          values.text(row.location, "Location").toLowerCase(),
        );
        if (!locationId)
          throw new Error(`Row ${index + 2}: location does not exist`);
        const productId = pantry.findOrCreateProduct({
          householdId: context.householdId,
          name: values.text(row.name, "Name"),
          category: values.optionalText(row.category, 80) || "Other",
          unit,
        });
        inventory.restock({
          ...context,
          idempotencyKey: `csv:${context.importId}:${index}`,
          productId,
          locationId,
          quantityMilli: values.quantityToMilli(row.quantity),
          purchaseDate: values.date(row.purchase_date, "Purchase date"),
          bestBeforeDate: values.date(row.best_before_date, "Best-before date"),
          useByDate: values.date(row.use_by_date, "Use-by date"),
          priceCents: values.moneyToCents(row.price),
        });
      }
      return rows.length;
    })
    .immediate();
}

module.exports = { importCsv };
