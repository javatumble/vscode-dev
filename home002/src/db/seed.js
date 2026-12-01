const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("./database");
const { migrate } = require("./migrate");
const { hashPassword } = require("../security/passwords");
const { PantryRepository } = require("../repositories/pantryRepository");
const { InventoryService } = require("../services/inventoryService");

async function seed() {
  const filename = process.env.DATABASE_PATH || "data/pantry.sqlite";
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = openDatabase(filename);
  migrate(db);
  const repository = new PantryRepository(db);
  if (repository.userByEmail("demo@example.com")) {
    console.log("Seed data already exists");
    db.close();
    return;
  }
  const passwordHash = await hashPassword("pantry-demo-2026");
  const account = repository.createAccount({
    email: "demo@example.com",
    passwordHash,
    displayName: "Demo Cook",
    householdName: "Demo Kitchen",
  });
  const locations = repository.locations(account.householdId);
  const service = new InventoryService(db);
  const samples = [
    ["Brown rice", "Grains", "g", 500, 1200, "Pantry", "2027-06-30", 649],
    [
      "Greek yogurt",
      "Dairy",
      "item",
      2,
      4,
      "Fridge",
      new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
      499,
    ],
    ["Chickpeas", "Canned goods", "can", 2, 5, "Pantry", "2028-01-15", 298],
    ["Frozen peas", "Vegetables", "g", 300, 900, "Freezer", "2027-03-01", 425],
  ];
  for (const [
    name,
    category,
    unit,
    low,
    quantity,
    location,
    expiry,
    price,
  ] of samples) {
    const productId = repository.createProduct({
      householdId: account.householdId,
      name,
      category,
      unit,
      lowStockMilli: low * 1000,
    });
    service.restock({
      householdId: account.householdId,
      userId: account.userId,
      idempotencyKey: `seed:${name}`,
      productId,
      locationId: locations.find((item) => item.name === location).id,
      quantityMilli: quantity * 1000,
      purchaseDate: new Date().toISOString().slice(0, 10),
      bestBeforeDate: expiry,
      useByDate: null,
      priceCents: price,
    });
  }
  db.close();
  console.log("Seeded demo@example.com / pantry-demo-2026");
}

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
