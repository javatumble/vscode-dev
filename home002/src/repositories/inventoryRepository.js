class InventoryRepository {
  constructor(db) {
    this.db = db;
  }

  findCommand(householdId, idempotencyKey) {
    return this.db
      .prepare(
        "SELECT * FROM inventory_commands WHERE household_id = ? AND idempotency_key = ?",
      )
      .get(householdId, idempotencyKey);
  }

  createCommand({ householdId, userId, idempotencyKey, type, note }) {
    return this.db
      .prepare(
        `
      INSERT INTO inventory_commands (household_id, user_id, idempotency_key, event_type, note)
      VALUES (?, ?, ?, ?, ?)
    `,
      )
      .run(householdId, userId, idempotencyKey, type, note || null)
      .lastInsertRowid;
  }

  getProduct(householdId, productId) {
    return this.db
      .prepare(
        "SELECT * FROM products WHERE household_id = ? AND id = ? AND archived_at IS NULL",
      )
      .get(householdId, productId);
  }

  getLocation(householdId, locationId) {
    return this.db
      .prepare(
        "SELECT * FROM storage_locations WHERE household_id = ? AND id = ?",
      )
      .get(householdId, locationId);
  }

  getBatch(householdId, batchId) {
    return this.db
      .prepare(
        "SELECT * FROM inventory_batches WHERE household_id = ? AND id = ?",
      )
      .get(householdId, batchId);
  }

  getFefoBatches(householdId, productId) {
    return this.db
      .prepare(
        `
      SELECT * FROM inventory_batches
      WHERE household_id = ? AND product_id = ? AND quantity_milli > 0
      ORDER BY COALESCE(use_by_date, best_before_date, '9999-12-31'), purchase_date, id
    `,
      )
      .all(householdId, productId);
  }

  createBatch(data) {
    return this.db
      .prepare(
        `
      INSERT INTO inventory_batches
        (household_id, product_id, location_id, quantity_milli, initial_quantity_milli,
         purchase_date, best_before_date, use_by_date, price_cents)
      VALUES (@householdId, @productId, @locationId, @quantityMilli, @quantityMilli,
              @purchaseDate, @bestBeforeDate, @useByDate, @priceCents)
    `,
      )
      .run(data).lastInsertRowid;
  }

  setBatchQuantity(batchId, quantityMilli) {
    const result = this.db
      .prepare(
        "UPDATE inventory_batches SET quantity_milli = ? WHERE id = ? AND ? >= 0",
      )
      .run(quantityMilli, batchId, quantityMilli);
    if (result.changes !== 1) throw new Error("Quantity cannot be negative");
  }

  addEvent({
    commandId,
    householdId,
    productId,
    batchId,
    deltaMilli,
    wasteCostCents = 0,
  }) {
    this.db
      .prepare(
        `
      INSERT INTO inventory_events
        (command_id, household_id, product_id, batch_id, quantity_delta_milli, waste_cost_cents)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        commandId,
        householdId,
        productId,
        batchId,
        deltaMilli,
        wasteCostCents,
      );
  }
}

module.exports = { InventoryRepository };
