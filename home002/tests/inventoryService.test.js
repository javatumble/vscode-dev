const { openDatabase } = require("../src/db/database");
const { migrate } = require("../src/db/migrate");
const { InventoryService } = require("../src/services/inventoryService");
const { importCsv } = require("../src/services/importService");

function fixture() {
  const db = openDatabase(":memory:");
  migrate(db);
  db.exec(`
    INSERT INTO households (id, name) VALUES (1, 'Test home');
    INSERT INTO users (id, email, password_hash, display_name) VALUES (1, 'test@example.com', 'hash', 'Tester');
    INSERT INTO household_members (household_id, user_id, role) VALUES (1, 1, 'owner');
    INSERT INTO storage_locations (id, household_id, name) VALUES (1, 1, 'Pantry');
    INSERT INTO products (id, household_id, name, unit) VALUES (1, 1, 'Rice', 'g');
  `);
  return db;
}

test("repeated restock and consume submissions are idempotent", () => {
  const db = fixture();
  const service = new InventoryService(db);
  const restock = {
    householdId: 1,
    userId: 1,
    idempotencyKey: "restock-1",
    productId: 1,
    locationId: 1,
    quantityMilli: 500000,
    purchaseDate: "2026-10-01",
    bestBeforeDate: "2027-04-01",
    useByDate: null,
    priceCents: 500,
  };
  service.restock(restock);
  expect(service.restock(restock).duplicate).toBe(true);

  const consume = {
    householdId: 1,
    userId: 1,
    idempotencyKey: "consume-1",
    productId: 1,
    quantityMilli: 100000,
    type: "consume",
  };
  service.mutate(consume);
  expect(service.mutate(consume).duplicate).toBe(true);

  expect(
    db.prepare("SELECT quantity_milli FROM inventory_batches").get()
      .quantity_milli,
  ).toBe(400000);
  expect(
    db.prepare("SELECT COUNT(*) AS count FROM inventory_commands").get().count,
  ).toBe(2);
  expect(
    db.prepare("SELECT COUNT(*) AS count FROM inventory_events").get().count,
  ).toBe(2);
  db.close();
});

test("FEFO consumption spans batches and rolls back insufficient stock", () => {
  const db = fixture();
  const service = new InventoryService(db);
  service.restock({
    householdId: 1,
    userId: 1,
    idempotencyKey: "r1",
    productId: 1,
    locationId: 1,
    quantityMilli: 100000,
    purchaseDate: "2026-01-01",
    bestBeforeDate: "2026-11-01",
    useByDate: null,
    priceCents: 100,
  });
  service.restock({
    householdId: 1,
    userId: 1,
    idempotencyKey: "r2",
    productId: 1,
    locationId: 1,
    quantityMilli: 200000,
    purchaseDate: "2026-02-01",
    bestBeforeDate: "2026-12-01",
    useByDate: null,
    priceCents: 200,
  });

  service.mutate({
    householdId: 1,
    userId: 1,
    idempotencyKey: "c1",
    productId: 1,
    quantityMilli: 150000,
    type: "consume",
  });
  expect(
    db
      .prepare("SELECT quantity_milli FROM inventory_batches ORDER BY id")
      .all()
      .map((row) => row.quantity_milli),
  ).toEqual([0, 150000]);
  expect(() =>
    service.mutate({
      householdId: 1,
      userId: 1,
      idempotencyKey: "c2",
      productId: 1,
      quantityMilli: 200000,
      type: "discard",
    }),
  ).toThrow("Insufficient stock");
  expect(
    db
      .prepare("SELECT quantity_milli FROM inventory_batches ORDER BY id")
      .all()
      .map((row) => row.quantity_milli),
  ).toEqual([0, 150000]);
  expect(
    db
      .prepare(
        "SELECT COUNT(*) AS count FROM inventory_commands WHERE idempotency_key = 'c2'",
      )
      .get().count,
  ).toBe(0);
  db.close();
});

test("CSV import is atomic when a later row is invalid", () => {
  const db = fixture();
  const csv = [
    "name,category,unit,location,quantity,purchase_date,best_before_date,use_by_date,price",
    "Lentils,Grains,g,Pantry,500,2026-10-01,2027-10-01,,3.50",
    "Oil,Pantry,litres,Pantry,1,2026-10-01,2027-10-01,,8.00",
  ].join("\n");
  expect(() =>
    importCsv(db, { householdId: 1, userId: 1, importId: "bad-import" }, csv),
  ).toThrow("Choose a valid unit");
  expect(db.prepare("SELECT COUNT(*) AS count FROM products").get().count).toBe(
    1,
  );
  expect(
    db.prepare("SELECT COUNT(*) AS count FROM inventory_batches").get().count,
  ).toBe(0);
  expect(
    db.prepare("SELECT COUNT(*) AS count FROM inventory_commands").get().count,
  ).toBe(0);
  db.close();
});
