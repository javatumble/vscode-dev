const request = require("supertest");
const { createApp } = require("../src/app");

function csrfFrom(response) {
  const match = response.text.match(/name="_csrf" value="([^"]+)"/);
  if (!match) throw new Error("CSRF token not found");
  return match[1];
}

async function register(agent, email = "owner@example.com") {
  const page = await agent.get("/register").expect(200);
  return agent
    .post("/register")
    .type("form")
    .send({
      _csrf: csrfFrom(page),
      name: "Owner",
      email,
      password: "LongPassword123!",
    })
    .expect(302)
    .expect("Location", "/homes");
}

describe("home maintenance application", () => {
  let app;
  afterEach(() => app.locals.database.close());

  beforeEach(() => {
    app = createApp({ databasePath: ":memory:" });
  });

  test("reports health and rejects unsafe requests without CSRF", async () => {
    await request(app).get("/health").expect(200, { status: "ok" });
    await request(app)
      .post("/login")
      .type("form")
      .send({ email: "a@example.com", password: "password" })
      .expect(403);
  });

  test("isolates homes by membership", async () => {
    const owner = request.agent(app);
    await register(owner);
    const homesPage = await owner.get("/homes").expect(200);
    const created = await owner
      .post("/homes")
      .type("form")
      .send({
        _csrf: csrfFrom(homesPage),
        name: "Private home",
        address: "1 Main Street",
      })
      .expect(302);

    const other = request.agent(app);
    await register(other, "other@example.com");
    await other.get(created.headers.location).expect(404);
  });

  test("creates an asset and recurring task, records completion, and exports CSV", async () => {
    const agent = request.agent(app);
    await register(agent);
    let page = await agent.get("/homes").expect(200);
    const home = await agent
      .post("/homes")
      .type("form")
      .send({ _csrf: csrfFrom(page), name: "Maple", address: "" })
      .expect(302);
    page = await agent.get(home.headers.location).expect(200);
    const asset = await agent
      .post(`${home.headers.location}/assets`)
      .type("form")
      .send({
        _csrf: csrfFrom(page),
        name: "Furnace",
        category: "HVAC",
        manufacturer: "",
        model: "",
        serialNumber: "",
        installedOn: "",
        warrantyExpiresOn: "",
        serviceProvider: "",
        notes: "",
      })
      .expect(302);

    page = await agent.get(asset.headers.location).expect(200);
    await agent
      .post(`${asset.headers.location}/tasks`)
      .type("form")
      .send({
        _csrf: csrfFrom(page),
        title: "Replace filter",
        notes: "",
        recurrenceValue: "1",
        recurrenceUnit: "months",
        lastCompletedOn: "",
        firstDueOn: "2024-01-31",
        estimatedCost: "20.50",
        serviceProvider: "",
      })
      .expect(302);

    page = await agent.get("/dashboard").expect(200);
    expect(page.text).toContain("Replace filter");
    const taskLocation = page.text.match(/href="(\/tasks\/\d+)"/)[1];
    page = await agent.get(taskLocation).expect(200);
    await agent
      .post(`${taskLocation}/complete`)
      .type("form")
      .send({
        _csrf: csrfFrom(page),
        completedOn: "2024-02-29",
        cost: "18.75",
        notes: "Replaced with MERV 8",
      })
      .expect(302)
      .expect("Location", taskLocation);

    page = await agent.get(taskLocation).expect(200);
    expect(page.text).toContain("2024-03-29");
    expect(page.text).toContain("Replaced with MERV 8");
    const csv = await agent
      .get("/export/tasks.csv")
      .expect(200)
      .expect("Content-Type", /text\/csv/);
    expect(csv.text).toContain("Maple,Furnace,Replace filter,2024-03-29");
  });
});
