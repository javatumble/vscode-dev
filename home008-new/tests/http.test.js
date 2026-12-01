const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../src/db/database");
const { migrate } = require("../src/db/migrations");
const { seed } = require("../src/db/seed");
const { createApp } = require("../src/app");

class TestClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  async request(method, route, options = {}) {
    const headers = {
      Accept: options.accept || "text/html",
      ...options.headers,
    };
    if (this.cookies.size)
      headers.Cookie = [...this.cookies]
        .map(([key, value]) => `${key}=${value}`)
        .join("; ");
    let body;
    if (options.json) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.json);
    }
    if (options.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(options.form);
    }
    const response = await fetch(`${this.baseUrl}${route}`, {
      method,
      headers,
      body,
      redirect: "manual",
    });
    const setCookies =
      response.headers.getSetCookie?.() ||
      [response.headers.get("set-cookie")].filter(Boolean);
    setCookies.forEach((cookie) => {
      const [pair] = cookie.split(";");
      const index = pair.indexOf("=");
      const key = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value) this.cookies.set(key, value);
      else this.cookies.delete(key);
    });
    return { response, status: response.status, text: await response.text() };
  }

  get(route, options) {
    return this.request("GET", route, options);
  }
  post(route, options) {
    return this.request("POST", route, options);
  }
  static csrf(html) {
    const match = html.match(/name="_csrf" value="([^"]+)"/);
    if (!match) throw new Error("CSRF token not found");
    return match[1];
  }
}

describe("PawLog native HTTP integration", () => {
  let db;
  let server;
  let baseUrl;
  let tempDirectory;
  const password = "PawLogDemo!2026";

  beforeAll(async () => {
    tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "pawlog-http-"));
    db = openDatabase(path.join(tempDirectory, "test.sqlite"));
    migrate(db);
    await seed(db, { password });
    const app = createApp({
      db,
      sessionSecret: "integration-test-secret-at-least-32-characters",
    });
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    db.close();
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  });

  async function login(role = "owner") {
    const client = new TestClient(baseUrl);
    const page = await client.get("/login");
    const result = await client.post("/login", {
      form: {
        _csrf: TestClient.csrf(page.text),
        email: `${role}@pawlog.test`,
        password,
      },
    });
    expect(result.status).toBe(303);
    return client;
  }

  test("health endpoint reports database availability", async () => {
    const result = await new TestClient(baseUrl).get("/health", {
      accept: "application/json",
    });
    expect(result.status).toBe(200);
    expect(JSON.parse(result.text)).toEqual({ status: "ok" });
  });

  test("unauthenticated dashboard returns 401", async () => {
    expect((await new TestClient(baseUrl).get("/")).status).toBe(401);
  });

  test("login validates required fields with 422", async () => {
    const client = new TestClient(baseUrl);
    const page = await client.get("/login");
    expect(
      (
        await client.post("/login", {
          form: { _csrf: TestClient.csrf(page.text) },
        })
      ).status,
    ).toBe(422);
  });

  test("rejects a missing CSRF token with a rendered 403", async () => {
    const client = new TestClient(baseUrl);
    await client.get("/login");
    const result = await client.post("/login", {
      form: { email: "owner@pawlog.test", password },
    });
    expect(result.status).toBe(403);
    expect(result.text).toContain("403 error");
  });

  test("login persists and dashboard renders", async () => {
    const client = await login();
    const result = await client.get("/");
    expect(result.status).toBe(200);
    expect(result.text).toContain("Today’s care");
    expect(result.text).toContain("Demo Owner");
  });

  test("logout destroys the session", async () => {
    const client = await login();
    const dashboard = await client.get("/");
    const logout = await client.post("/logout", {
      form: { _csrf: TestClient.csrf(dashboard.text) },
    });
    expect(logout.status).toBe(303);
    expect((await client.get("/")).status).toBe(401);
  });

  test("household isolation hides records with 404", async () => {
    const client = await login();
    expect(
      (await client.get("/households/2/pets/1", { accept: "application/json" }))
        .status,
    ).toBe(404);
    expect(
      (
        await client.get("/households/1/pets/999", {
          accept: "application/json",
        })
      ).status,
    ).toBe(404);
  });

  test("owner records a dose and duplicate retry is idempotent", async () => {
    const client = await login();
    const dashboard = await client.get("/");
    const csrf = TestClient.csrf(dashboard.text);
    const payload = {
      _csrf: csrf,
      eventType: "completed",
      requestId: "http-owner-dose-1",
    };
    const first = await client.post("/households/1/doses/1/events", {
      json: payload,
      accept: "application/json",
    });
    const second = await client.post("/households/1/doses/1/events", {
      json: payload,
      accept: "application/json",
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(JSON.parse(second.text).duplicate).toBe(true);
  });

  test("caregiver can record a dose", async () => {
    const client = await login("caregiver");
    const page = await client.get("/");
    const result = await client.post("/households/1/doses/1/events", {
      json: {
        _csrf: TestClient.csrf(page.text),
        eventType: "skipped",
        requestId: "http-caregiver-dose-1",
      },
      accept: "application/json",
    });
    expect(result.status).toBe(201);
  });

  test("viewer receives 403 when recording a dose", async () => {
    const client = await login("viewer");
    const page = await client.get("/");
    const result = await client.post("/households/1/doses/1/events", {
      json: {
        _csrf: TestClient.csrf(page.text),
        eventType: "completed",
        requestId: "http-viewer-dose-1",
      },
      accept: "application/json",
    });
    expect(result.status).toBe(403);
  });

  test("invalid dose payload returns 422", async () => {
    const client = await login();
    const page = await client.get("/");
    const result = await client.post("/households/1/doses/1/events", {
      json: {
        _csrf: TestClient.csrf(page.text),
        eventType: "unknown",
        requestId: "",
      },
      accept: "application/json",
    });
    expect(result.status).toBe(422);
  });

  test("empty CSV export retains headers", async () => {
    const client = await login();
    const result = await client.get("/export.csv", { accept: "text/csv" });
    expect(result.status).toBe(200);
    expect(result.text).toBe("pet,recorded_at,type,detail\r\n");
  });
});
