const http = require("node:http");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { seed } = require("../src/db/seed");
const { openDatabase, migrate } = require("../src/db");

function request(port, path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        port,
        path,
        method: options.method || "GET",
        headers: options.headers || {},
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, body }),
        );
      },
    );
    req.on("error", reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe("HTTP application", () => {
  let serverProcess;
  let port;
  const databasePath = path.join(__dirname, "http-test.db");

  beforeAll(async () => {
    for (const suffix of ["", "-shm", "-wal"])
      fs.rmSync(databasePath + suffix, { force: true });
    const db = openDatabase(databasePath);
    migrate(db);
    seed(db);
    db.close();
    port = await new Promise((resolve) => {
      const probe = net.createServer();
      probe.listen(0, () => {
        const selected = probe.address().port;
        probe.close(() => resolve(selected));
      });
    });
    serverProcess = spawn(process.execPath, ["src/server.js"], {
      cwd: path.join(__dirname, ".."),
      env: {
        ...process.env,
        PORT: String(port),
        DATABASE_PATH: databasePath,
        SESSION_SECRET: "test-secret-at-least-32-characters",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await new Promise((resolve, reject) => {
      serverProcess.stdout.once("data", resolve);
      serverProcess.stderr.once("data", (data) =>
        reject(new Error(data.toString())),
      );
      serverProcess.once("exit", (code) =>
        reject(new Error(`Server exited with code ${code}`)),
      );
    });
  });
  afterAll(async () => {
    const exited = new Promise((resolve) =>
      serverProcess.once("exit", resolve),
    );
    serverProcess.kill("SIGTERM");
    await exited;
    for (const suffix of ["", "-shm", "-wal"])
      fs.rmSync(databasePath + suffix, { force: true });
  });

  test("health endpoint reports database readiness", async () => {
    const response = await request(port, "/health");
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ status: "ok" });
  });

  test("rejects a state-changing request without a CSRF token", async () => {
    const page = await request(port, "/login");
    const cookie = page.headers["set-cookie"][0].split(";")[0];
    const response = await request(port, "/login", {
      method: "POST",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body: "email=alex%40example.com&password=demo-password",
    });
    expect(response.status).toBe(403);
  });

  test("authenticates and renders today dashboard", async () => {
    const page = await request(port, "/login");
    const cookie = page.headers["set-cookie"][0].split(";")[0];
    const token = page.body.match(/name="_csrf" value="([^"]+)"/)[1];
    const body = new URLSearchParams({
      _csrf: token,
      email: "alex@example.com",
      password: "demo-password",
    }).toString();
    const login = await request(port, "/login", {
      method: "POST",
      headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    expect(login.status).toBe(302);
    const authenticatedCookie = login.headers["set-cookie"][0].split(";")[0];
    const dashboard = await request(port, "/", {
      headers: { cookie: authenticatedCookie },
    });
    expect(dashboard.status).toBe(200);
    expect(dashboard.body).toContain("Medication checklist");
    expect(dashboard.body).toContain("Record-keeping only.");
  });
});
