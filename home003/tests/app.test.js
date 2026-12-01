const request = require("supertest");
const { createApp } = require("../src/app");
const { createDatabase } = require("../src/db");
const { hashPassword } = require("../src/security/passwords");

let db;
let app;

function csrfFrom(response) {
  const match = response.text.match(/name="_csrf" value="([^"]+)"/);
  if (!match) throw new Error("CSRF token not found");
  return match[1];
}

async function login(agent, email) {
  const page = await agent.get("/login");
  return agent
    .post("/login")
    .type("form")
    .send({ _csrf: csrfFrom(page), email, password: "test-password" });
}

beforeEach(() => {
  db = createDatabase(":memory:");
  app = createApp({ db });
  const password = hashPassword("test-password");
  db.exec(`
    INSERT INTO households (id, name) VALUES (1, 'First Home'), (2, 'Other Home');
    INSERT INTO users (id, email, password_hash, display_name) VALUES
      (1, 'adult@test.local', '${password}', 'Avery'),
      (2, 'member@test.local', '${password}', 'Morgan'),
      (3, 'other@test.local', '${password}', 'Outside');
    INSERT INTO memberships (household_id, user_id, role, age, available_days) VALUES
      (1, 1, 'adult', 35, '["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]'),
      (1, 2, 'member', 14, '["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]'),
      (2, 3, 'adult', 40, '["Monday"]');
    INSERT INTO chores (id, household_id, name, points, min_age, preferred_days) VALUES
      (1, 1, 'First home chore', 3, 10, '["Monday"]'),
      (2, 2, 'Private other chore', 5, 0, '["Monday"]');
    INSERT INTO assignments (id, household_id, chore_id, user_id, week_start, due_date, points) VALUES
      (1, 1, 1, 1, '2026-11-02', '2026-11-02', 3),
      (2, 2, 2, 3, '2026-11-02', '2026-11-02', 5);
  `);
});

afterEach(() => db.close());

test("health endpoint is available and Helmet sets security headers", async () => {
  const response = await request(app).get("/health").expect(200);
  expect(response.body).toEqual({ status: "ok" });
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
});

test("rejects state changes without a CSRF token", async () => {
  await request(app)
    .post("/login")
    .send({ email: "adult@test.local", password: "test-password" })
    .expect(403);
});

test("authenticated board is isolated to the selected household", async () => {
  const agent = request.agent(app);
  await login(agent, "adult@test.local").then((response) =>
    expect(response.status).toBe(302),
  );
  const board = await agent.get("/board?week=2026-11-02").expect(200);
  expect(board.text).toContain("First home chore");
  expect(board.text).not.toContain("Private other chore");
});

test("adult can generate a rotation with a reproducible seed", async () => {
  db.prepare("DELETE FROM assignments WHERE household_id = 1").run();
  const agent = request.agent(app);
  await login(agent, "adult@test.local");
  const board = await agent.get("/board?week=2026-11-02");
  await agent
    .post("/rotation/generate")
    .type("form")
    .send({
      _csrf: csrfFrom(board),
      weekStart: "2026-11-02",
      seed: "integration-seed",
    })
    .expect(302);
  const assignment = db
    .prepare("SELECT * FROM assignments WHERE household_id = 1")
    .get();
  expect(assignment).toMatchObject({
    chore_id: 1,
    week_start: "2026-11-02",
    due_date: "2026-11-02",
  });
});

test("member cannot generate or complete another member assignment", async () => {
  const agent = request.agent(app);
  await login(agent, "member@test.local");
  const board = await agent.get("/board?week=2026-11-02");
  const token = csrfFrom(board);
  await agent
    .post("/rotation/generate")
    .type("form")
    .send({ _csrf: token, weekStart: "2026-11-02" })
    .expect(403);
  const refreshed = await agent.get("/board?week=2026-11-02");
  await agent
    .post("/assignments/1/complete")
    .type("form")
    .send({ _csrf: csrfFrom(refreshed) })
    .expect(403);
});
