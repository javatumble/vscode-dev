const request = require("supertest");
const { createApp } = require("../src/app");
const { openDatabase } = require("../src/db");

function csrfFrom(response) {
  const match = response.text.match(/name="_csrf" value="([^"]+)"/);
  if (!match) throw new Error("CSRF token not found");
  return match[1];
}

async function register(agent, details) {
  const page = await agent.get("/register");
  return agent
    .post("/register")
    .type("form")
    .send({
      _csrf: csrfFrom(page),
      displayName: details.name,
      email: details.email,
      password: "a-secure-password",
      householdName: `${details.name} household`,
      gardenName: `${details.name} garden`,
      zone: "7a",
      hemisphere: "north",
      lastFrost: "2027-05-10",
      firstFrost: "2027-10-15",
    });
}

describe("authenticated garden workflow", () => {
  let database;
  let app;

  beforeEach(() => {
    database = openDatabase(":memory:");
    app = createApp({ database, sessionSecret: "integration-test-secret" });
  });

  afterEach(() => database.close());

  it("requires authentication and rejects missing CSRF tokens", async () => {
    await request(app).get("/gardens").expect(302).expect("Location", "/login");
    await request(app)
      .post("/login")
      .send({ email: "nobody@example.com" })
      .expect(403);
  });

  it("creates a garden, manages a bed, and exports authorized data", async () => {
    const agent = request.agent(app);
    await register(agent, { name: "Alex", email: "alex@example.com" }).then(
      (response) => {
        expect(response.status).toBe(302);
        expect(response.headers.location).toBe("/gardens");
      },
    );

    const garden = database.prepare("SELECT * FROM gardens").get();
    const dashboard = await agent.get(`/gardens/${garden.id}`).expect(200);
    expect(dashboard.text).toContain("Planting windows");
    expect(dashboard.text).toContain("Bed layout");

    await agent
      .post(`/gardens/${garden.id}/beds`)
      .type("form")
      .send({
        _csrf: csrfFrom(dashboard),
        name: "Kitchen bed",
        widthCm: 120,
        lengthCm: 240,
        row: 1,
        column: 1,
      })
      .expect(302);
    expect(database.prepare("SELECT name FROM beds").get().name).toBe(
      "Kitchen bed",
    );

    const exported = await agent
      .get(`/gardens/${garden.id}/export.csv`)
      .expect(200)
      .expect("Content-Type", /text\/csv/);
    expect(exported.text).toContain("crop,variety,method");
  });

  it("does not reveal another household garden", async () => {
    const first = request.agent(app);
    await register(first, { name: "First", email: "first@example.com" });
    const firstGarden = database
      .prepare("SELECT id FROM gardens ORDER BY id")
      .get();

    const second = request.agent(app);
    await register(second, { name: "Second", email: "second@example.com" });
    await second.get(`/gardens/${firstGarden.id}`).expect(404);
    await second.get(`/gardens/${firstGarden.id}/export.csv`).expect(404);
  });
});
