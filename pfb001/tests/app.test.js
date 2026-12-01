const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../src/app");

let app;
let db;
let dataDir;
let server;
let baseUrl;

function formBody(values) {
  return new URLSearchParams(values).toString();
}

async function request(pathname, options = {}) {
  return fetch(`${baseUrl}${pathname}`, { redirect: "manual", ...options });
}

async function createUserAndLogin() {
  await request("/setup", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: formBody({
      name: "Alex",
      password: "a-strong-passphrase",
      confirmPassword: "a-strong-passphrase",
    }),
  });
  const login = await request("/login", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: formBody({ password: "a-strong-passphrase" }),
  });
  return login.headers.get("set-cookie").split(";")[0];
}

async function getCsrf(cookie, pathname = "/dashboard") {
  const response = await request(pathname, { headers: { cookie } });
  const html = await response.text();
  return html.match(/name="_csrf" value="([^"]+)"/)[1];
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ledgerly-test-"));
  app = createApp({ dataDir, appSecret: "integration-test-secret" });
  db = app.locals.db;
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test("first run setup creates one user and authenticates a private session", async () => {
  const home = await request("/");
  expect(home.status).toBe(302);
  expect(home.headers.get("location")).toBe("/setup");

  const cookie = await createUserAndLogin();
  expect(cookie).toMatch(/^session=/);

  const dashboard = await request("/dashboard", { headers: { cookie } });
  expect(dashboard.status).toBe(200);
  expect(await dashboard.text()).toContain("Your money at a glance");
  expect(db.prepare("SELECT count(*) AS count FROM users").get().count).toBe(1);
});

test("mutations require a valid session-bound CSRF token", async () => {
  const cookie = await createUserAndLogin();
  const rejected = await request("/expenses", {
    method: "POST",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: formBody({
      spentOn: "2026-10-10",
      merchant: "Market",
      category: "Groceries",
      amount: "20.00",
    }),
  });
  expect(rejected.status).toBe(403);
  expect(db.prepare("SELECT count(*) AS count FROM expenses").get().count).toBe(
    0,
  );
});

test("stores credentials encrypted and produces bill and spending reports", async () => {
  const cookie = await createUserAndLogin();
  const csrf = await getCsrf(cookie);
  const headers = {
    cookie,
    "content-type": "application/x-www-form-urlencoded",
  };

  const accountResponse = await request("/accounts", {
    method: "POST",
    headers,
    body: formBody({
      _csrf: csrf,
      name: "Primary Checking",
      type: "Bank",
      institution: "Example Bank",
      websiteUrl: "https://example.com",
      username: "alex-user",
      password: "vault-password",
      notes: "Security question hint",
      balance: "1420.50",
    }),
  });
  expect(accountResponse.status).toBe(302);
  const account = db.prepare("SELECT * FROM accounts").get();
  expect(account.username_enc).not.toContain("alex-user");
  expect(account.password_enc).not.toContain("vault-password");

  const detail = await request(`/accounts/${account.id}`, {
    headers: { cookie },
  });
  const detailHtml = await detail.text();
  expect(detailHtml).toContain("alex-user");
  expect(detail.headers.get("cache-control")).toBe("no-store");

  await request("/bills", {
    method: "POST",
    headers,
    body: formBody({
      _csrf: csrf,
      name: "Mortgage",
      amount: "1850.00",
      dueDay: "1",
      category: "Housing",
      accountId: String(account.id),
    }),
  });
  await request("/expenses", {
    method: "POST",
    headers,
    body: formBody({
      _csrf: csrf,
      spentOn: "2026-10-10",
      merchant: "Neighborhood Market",
      category: "Groceries",
      amount: "84.25",
      accountId: String(account.id),
      notes: "Weekly groceries",
    }),
  });

  const reports = await request("/reports?month=2026-10", {
    headers: { cookie },
  });
  const reportHtml = await reports.text();
  expect(reportHtml).toContain("Groceries");
  expect(reportHtml).toContain("$84.25");
  expect(reportHtml).toContain("Neighborhood Market");

  const csv = await request("/reports/expenses.csv?month=2026-10", {
    headers: { cookie },
  });
  expect(csv.headers.get("content-type")).toContain("text/csv");
  expect(await csv.text()).toContain(
    '"Neighborhood Market","Groceries","84.25"',
  );
});
