const { InventoryRepository } = require("../repositories/inventoryRepository");

class InventoryService {
  constructor(db) {
    this.db = db;
    this.repository = new InventoryRepository(db);
  }

  mutate(input) {
    return this.db
      .transaction(() => {
        const existing = this.repository.findCommand(
          input.householdId,
          input.idempotencyKey,
        );
        if (existing) return { commandId: existing.id, duplicate: true };

        const product = this.repository.getProduct(
          input.householdId,
          input.productId,
        );
        if (!product) throw new Error("Product not found");
        if (
          !Number.isSafeInteger(input.quantityMilli) ||
          input.quantityMilli <= 0
        )
          throw new Error("Quantity must be positive");
        if (!["consume", "discard", "adjust"].includes(input.type))
          throw new Error("Invalid event type");

        const commandId = this.repository.createCommand(input);
        let remaining = input.quantityMilli;
        const batches = input.batchId
          ? [this.repository.getBatch(input.householdId, input.batchId)].filter(
              Boolean,
            )
          : this.repository.getFefoBatches(input.householdId, input.productId);

        for (const batch of batches) {
          if (batch.product_id !== input.productId)
            throw new Error("Batch does not belong to product");
          if (remaining === 0) break;
          const amount =
            input.type === "adjust"
              ? remaining
              : Math.min(remaining, batch.quantity_milli);
          const nextQuantity =
            input.type === "adjust"
              ? input.adjustmentDirection === "increase"
                ? batch.quantity_milli + amount
                : batch.quantity_milli - amount
              : batch.quantity_milli - amount;
          if (nextQuantity < 0) throw new Error("Insufficient stock");
          const deltaMilli = nextQuantity - batch.quantity_milli;
          const wasteCostCents =
            input.type === "discard"
              ? Math.round(
                  (batch.price_cents * amount) / batch.initial_quantity_milli,
                )
              : 0;
          this.repository.setBatchQuantity(batch.id, nextQuantity);
          this.repository.addEvent({
            commandId,
            householdId: input.householdId,
            productId: input.productId,
            batchId: batch.id,
            deltaMilli,
            wasteCostCents,
          });
          remaining -= amount;
        }

        if (remaining > 0) throw new Error("Insufficient stock");
        return { commandId, duplicate: false };
      })
      .immediate();
  }

  restock(input) {
    return this.db
      .transaction(() => {
        const existing = this.repository.findCommand(
          input.householdId,
          input.idempotencyKey,
        );
        if (existing) return { commandId: existing.id, duplicate: true };
        const product = this.repository.getProduct(
          input.householdId,
          input.productId,
        );
        if (!product) throw new Error("Product not found");
        if (!this.repository.getLocation(input.householdId, input.locationId))
          throw new Error("Location not found");
        if (
          !Number.isSafeInteger(input.quantityMilli) ||
          input.quantityMilli <= 0
        )
          throw new Error("Quantity must be positive");
        const commandId = this.repository.createCommand({
          ...input,
          type: "restock",
        });
        const batchId = this.repository.createBatch(input);
        this.repository.addEvent({
          commandId,
          householdId: input.householdId,
          productId: input.productId,
          batchId,
          deltaMilli: input.quantityMilli,
        });
        return { commandId, batchId, duplicate: false };
      })
      .immediate();
  }
}

module.exports = { InventoryService };
