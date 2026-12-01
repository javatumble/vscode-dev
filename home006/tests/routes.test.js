const request = require("supertest");
const { createApp } = require("../src/app");
const { openDatabase } = require("../src/db");

function tokenFrom(response) {
  return response.text.match(/name="_csrf" value="([a-f0-9]+)"/)[1];
}

async function register(agent, values) {
  const page = await agent.get("/register");
  return agent
    .post("/register")
    .type("form")
    .send({ _csrf: tokenFrom(page), password: "a-secure-password", ...values })
    .expect(302)
    .expect("Location", "/");
}

describe("HTTP routes", () => {
  let db;
  let app;

  beforeEach(() => {
    db = openDatabase(":memory:");
    app = createApp({ db, memorySessions: true, sessionSecret: "test-secret" });
  });

  afterEach(() => db.close());

  test("health endpoint reports SQLite readiness", async () => {
    await request(app).get("/health").expect(200, { status: "ok" });
  });

  test("unsafe requests require a CSRF token", async () => {
    await request(app).post("/register").type("form").send({}).expect(403);
  });

  test("registration authenticates and renders the dashboard", async () => {
    const agent = request.agent(app);
    await register(agent, {
      name: "Alex",
      householdName: "Oak House",
      email: "alex@example.com",
    });
    const dashboard = await agent.get("/").expect(200);
    expect(dashboard.text).toContain("Oak House");
    expect(dashboard.text).toContain("Rolling 90-day calendar");
  });

  test("household data is isolated between authenticated sessions", async () => {
    const first = request.agent(app);
    const second = request.agent(app);
    await register(first, {
      name: "Alex",
      householdName: "First House",
      email: "first@example.com",
    });
    await register(second, {
      name: "Blair",
      householdName: "Second House",
      email: "second@example.com",
    });
    const firstDashboard = await first.get("/");
    await first
      .post("/entries")
      .type("form")
      .send({
        _csrf: tokenFrom(firstDashboard),
        name: "Private rent",
        kind: "bill",
        amount: "950.00",
        startDate: "2026-11-01",
        recurrence: "monthly",
      })
      .expect(302);
    expect((await first.get("/")).text).toContain("Private rent");
    expect((await second.get("/")).text).not.toContain("Private rent");
  });
});
