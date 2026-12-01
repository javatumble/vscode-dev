const request = require("supertest");
const { openDatabase } = require("../src/db/database");
const { createApp } = require("../src/app");

function csrf(html) {
  return html.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
}

describe("application", () => {
  let database;
  let app;
  beforeEach(() => {
    database = openDatabase(":memory:");
    app = createApp({ database, sessionSecret: "test-secret" });
  });
  afterEach(() => database.close());

  test("health endpoint reports readiness", async () => {
    await request(app).get("/health").expect(200, { status: "ok" });
  });

  test("requires CSRF and isolates meters by household", async () => {
    const first = request.agent(app);
    const registration = await first.get("/register");
    await first
      .post("/register")
      .type("form")
      .send({
        _csrf: csrf(registration.text),
        householdName: "First",
        email: "first@example.com",
        password: "long-password-one",
        timezone: "UTC",
        currency: "USD",
      })
      .expect(302);
    const dashboard = await first.get("/dashboard");
    const created = await first
      .post("/meters")
      .type("form")
      .send({
        _csrf: csrf(dashboard.text),
        name: "Water",
        utility: "water",
        unit: "L",
        rolloverValue: "",
      })
      .expect(302);
    const meterUrl = created.headers.location;

    const second = request.agent(app);
    const secondRegistration = await second.get("/register");
    await second
      .post("/register")
      .type("form")
      .send({
        _csrf: csrf(secondRegistration.text),
        householdName: "Second",
        email: "second@example.com",
        password: "long-password-two",
        timezone: "UTC",
        currency: "USD",
      });
    await second.get(meterUrl).expect(404);
    await first
      .post(`${meterUrl}/readings`)
      .type("form")
      .send({ value: 1, recordedAt: "2025-01-01T00:00" })
      .expect(403);
  });
});
