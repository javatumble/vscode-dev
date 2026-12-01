const request = require("supertest");
const { openDatabase } = require("../src/db/database");
const { migrate } = require("../src/db/migrate");
const { createApp } = require("../src/app");

function csrf(html) {
  return html.match(/name="_csrf" value="([^"]+)"/)?.[1];
}

async function register(agent, details) {
  const page = await agent.get("/register").expect(200);
  return agent
    .post("/register")
    .type("form")
    .send({
      _csrf: csrf(page.text),
      password: "strong-password-123",
      ...details,
    })
    .expect(302);
}

describe("Pantry Ledger web application", () => {
  let db;
  let app;

  beforeEach(() => {
    db = openDatabase(":memory:");
    migrate(db);
    app = createApp(db, {
      test: true,
      disableRateLimit: true,
      sessionSecret: "integration-test-secret",
    });
  });

  afterEach(() => db.close());

  test("health is public and state-changing routes require CSRF", async () => {
    await request(app).get("/health").expect(200, { status: "ok" });
    await request(app)
      .post("/register")
      .type("form")
      .send({ email: "no-token@example.com" })
      .expect(403);
  });

  test("registration isolates households and rejects a foreign location", async () => {
    const first = request.agent(app);
    const second = request.agent(app);
    await register(first, {
      email: "first@example.com",
      displayName: "First",
      householdName: "First home",
    });
    await register(second, {
      email: "second@example.com",
      displayName: "Second",
      householdName: "Second home",
    });

    const firstHousehold = db
      .prepare(
        "SELECT household_id FROM household_members hm JOIN users u ON u.id = hm.user_id WHERE u.email = 'first@example.com'",
      )
      .get().household_id;
    const secondHousehold = db
      .prepare(
        "SELECT household_id FROM household_members hm JOIN users u ON u.id = hm.user_id WHERE u.email = 'second@example.com'",
      )
      .get().household_id;
    const foreignLocation = db
      .prepare(
        "SELECT id FROM storage_locations WHERE household_id = ? LIMIT 1",
      )
      .get(secondHousehold).id;
    db.prepare(
      "INSERT INTO products (household_id, name, unit) VALUES (?, 'Private oats', 'g')",
    ).run(firstHousehold);
    const productId = db
      .prepare(
        "SELECT id FROM products WHERE household_id = ? AND name = 'Private oats'",
      )
      .get(firstHousehold).id;

    const inventoryPage = await first.get("/inventory").expect(200);
    await first
      .post("/restock")
      .type("form")
      .send({
        _csrf: csrf(inventoryPage.text),
        idempotencyKey: "foreign-location",
        productId,
        locationId: foreignLocation,
        quantity: "10",
        price: "1",
      })
      .expect(422)
      .expect(/Location not found/);
    expect(
      db.prepare("SELECT COUNT(*) AS count FROM inventory_batches").get().count,
    ).toBe(0);
    await second
      .get("/inventory")
      .expect(200)
      .expect((response) =>
        expect(response.text).not.toContain("Private oats"),
      );
  });

  test("repeated HTTP mutation is idempotent and exports current stock", async () => {
    const agent = request.agent(app);
    await register(agent, {
      email: "cook@example.com",
      displayName: "Cook",
      householdName: "Kitchen",
    });
    const householdId = db
      .prepare(
        "SELECT household_id FROM household_members hm JOIN users u ON u.id = hm.user_id WHERE u.email = 'cook@example.com'",
      )
      .get().household_id;
    const productId = db
      .prepare(
        "INSERT INTO products (household_id, name, unit, low_stock_milli) VALUES (?, 'Beans', 'can', 2000)",
      )
      .run(householdId).lastInsertRowid;
    const locationId = db
      .prepare(
        "SELECT id FROM storage_locations WHERE household_id = ? AND name = 'Pantry'",
      )
      .get(householdId).id;
    const page = await agent.get("/inventory").expect(200);
    const payload = {
      _csrf: csrf(page.text),
      idempotencyKey: "same-click-twice",
      productId,
      locationId,
      quantity: "4",
      price: "6.00",
      purchaseDate: "2026-10-30",
      bestBeforeDate: "2027-10-30",
    };
    await agent.post("/restock").type("form").send(payload).expect(302);
    await agent.post("/restock").type("form").send(payload).expect(302);

    expect(
      db.prepare("SELECT COUNT(*) AS count FROM inventory_batches").get().count,
    ).toBe(1);
    const exported = await agent
      .get("/export/inventory.json")
      .expect(200)
      .expect("Content-Type", /json/);
    expect(exported.body.inventory[0]).toMatchObject({
      name: "Beans",
      unit: "can",
      quantity: 4,
      price: 6,
    });
  });
});
