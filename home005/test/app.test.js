const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");
const { createApp } = require("../src/app");
const { openDatabase } = require("../src/db");
const { hashPassword } = require("../src/services/password");

function csrfFrom(response) {
  return response.text.match(/name="_csrf" value="([^"]+)"/)[1];
}

describe("authorization and evidence uploads", () => {
  let app;
  let db;
  let dataDir;
  let owner;
  let viewer;
  let outsider;
  let itemId;

  beforeAll(async () => {
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "hearth-app-"));
    db = openDatabase(":memory:");
    app = createApp({
      db,
      config: { dataDir, isProduction: false, sessionTtlMs: 3600000 },
    });
    const passwordHash = await hashPassword("testing-password-123");
    const household = db
      .prepare("INSERT INTO households (name) VALUES (?)")
      .run("Test Home").lastInsertRowid;
    const otherHousehold = db
      .prepare("INSERT INTO households (name) VALUES (?)")
      .run("Other Home").lastInsertRowid;
    const addUser = (email, name, householdId, role) => {
      const id = db
        .prepare(
          "INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
        )
        .run(email, passwordHash, name).lastInsertRowid;
      db.prepare("INSERT INTO household_members VALUES (?, ?, ?)").run(
        householdId,
        id,
        role,
      );
      return request.agent(app);
    };
    owner = addUser("owner@test.local", "Owner", household, "owner");
    viewer = addUser("viewer@test.local", "Viewer", household, "viewer");
    outsider = addUser("other@test.local", "Other", otherHousehold, "owner");
    itemId = db
      .prepare("INSERT INTO items (household_id, name) VALUES (?, ?)")
      .run(household, "Camera").lastInsertRowid;

    async function login(agent, email) {
      const page = await agent.get("/login");
      await agent
        .post("/login")
        .type("form")
        .send({
          _csrf: csrfFrom(page),
          email,
          password: "testing-password-123",
        })
        .expect(302);
    }
    await login(owner, "owner@test.local");
    await login(viewer, "viewer@test.local");
    await login(outsider, "other@test.local");
  });

  afterAll(() => {
    db.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  test("blocks a viewer from creating items", async () => {
    const page = await viewer.get("/items");
    await viewer
      .post("/items")
      .type("form")
      .send({ _csrf: csrfFrom(page), name: "Forbidden item" })
      .expect(403);
  });

  test("rejects a file whose signature does not match its allowed type", async () => {
    const page = await owner.get(`/items/${itemId}`);
    await owner
      .post(`/items/${itemId}/attachments`)
      .field("_csrf", csrfFrom(page))
      .attach("evidence", Buffer.from("not really a jpeg"), {
        filename: "receipt.jpg",
        contentType: "image/jpeg",
      })
      .expect(400);
  });

  test("stores valid evidence and enforces household authorization on download", async () => {
    const page = await owner.get(`/items/${itemId}`);
    await owner
      .post(`/items/${itemId}/attachments`)
      .field("_csrf", csrfFrom(page))
      .attach("evidence", Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00]), {
        filename: "camera.jpg",
        contentType: "image/jpeg",
      })
      .expect(302);
    const attachment = db
      .prepare("SELECT * FROM attachments WHERE item_id = ?")
      .get(itemId);
    await outsider.get(`/attachments/${attachment.id}/download`).expect(404);
    const response = await owner
      .get(`/attachments/${attachment.id}/download`)
      .expect(200);
    expect(response.headers["content-disposition"]).toContain("camera.jpg");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["cache-control"]).toContain("no-store");
  });

  test("requires authentication for exports", async () => {
    await request(app)
      .get("/exports/inventory.json")
      .expect(302)
      .expect("Location", "/login");
  });
});
