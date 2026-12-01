const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const { createDatabase } = require("./db");
const {
  decrypt,
  deriveKey,
  encrypt,
  getAppSecret,
  hashPassword,
  safeEqual,
  tokenHash,
  verifyPassword,
} = require("./security");

function moneyToCents(value) {
  const amount = Number.parseFloat(value);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

function normalizeExternalUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .filter(Boolean)
      .map((item) => {
        const [key, ...value] = item.trim().split("=");
        return [key, decodeURIComponent(value.join("="))];
      }),
  );
}

function createApp(options = {}) {
  const dataDir = options.dataDir || path.join(__dirname, "..", "data");
  const db = options.db || createDatabase(path.join(dataDir, "finance.db"));
  const encryptionKey = deriveKey(options.appSecret || getAppSecret(dataDir));
  const app = express();

  app.locals.formatMoney = (cents) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(cents / 100);
  app.locals.today = () => new Date().toISOString().slice(0, 10);
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "..", "views"));
  app.use(express.urlencoded({ extended: false }));
  app.use(express.static(path.join(__dirname, "..", "public")));

  app.use((req, res, next) => {
    res.locals.user = null;
    res.locals.csrfToken = "";
    res.locals.path = req.path;
    const sessionToken = parseCookies(req.headers.cookie).session;
    if (!sessionToken) return next();

    const session = db
      .prepare(
        `
      SELECT sessions.*, users.name
      FROM sessions JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > CURRENT_TIMESTAMP
    `,
      )
      .get(tokenHash(sessionToken));
    if (!session) return next();

    req.session = session;
    req.user = { id: session.user_id, name: session.name };
    res.locals.user = req.user;
    res.locals.csrfToken = crypto
      .createHmac("sha256", session.csrf_secret)
      .update("csrf")
      .digest("base64url");
    next();
  });

  function requireAuth(req, res, next) {
    if (!req.user) return res.redirect("/login");
    next();
  }

  function requireCsrf(req, res, next) {
    if (!req.session)
      return res
        .status(403)
        .render("error", {
          title: "Session expired",
          message: "Sign in and try again.",
        });
    const expected = crypto
      .createHmac("sha256", req.session.csrf_secret)
      .update("csrf")
      .digest("base64url");
    if (!safeEqual(req.body._csrf, expected)) {
      return res
        .status(403)
        .render("error", {
          title: "Request blocked",
          message: "The security token was invalid. Refresh and try again.",
        });
    }
    next();
  }

  app.get("/", (req, res) => {
    const userExists = db.prepare("SELECT 1 FROM users LIMIT 1").get();
    if (!userExists) return res.redirect("/setup");
    if (!req.user) return res.redirect("/login");
    res.redirect("/dashboard");
  });

  app.get("/setup", (req, res) => {
    if (db.prepare("SELECT 1 FROM users LIMIT 1").get())
      return res.redirect("/login");
    res.render("setup", { title: "Create your private vault", error: null });
  });

  app.post("/setup", (req, res) => {
    if (db.prepare("SELECT 1 FROM users LIMIT 1").get())
      return res.status(403).send("Setup is complete.");
    const { name, password, confirmPassword } = req.body;
    if (
      !name?.trim() ||
      password?.length < 12 ||
      password !== confirmPassword
    ) {
      return res
        .status(400)
        .render("setup", {
          title: "Create your private vault",
          error:
            "Use your name and a matching password of at least 12 characters.",
        });
    }
    db.prepare("INSERT INTO users (name, password_hash) VALUES (?, ?)").run(
      name.trim(),
      hashPassword(password),
    );
    res.redirect("/login?setup=1");
  });

  app.get("/login", (req, res) => {
    if (req.user) return res.redirect("/dashboard");
    res.render("login", {
      title: "Sign in",
      error: null,
      setup: req.query.setup === "1",
    });
  });

  app.post("/login", (req, res) => {
    const user = db.prepare("SELECT * FROM users LIMIT 1").get();
    if (!user || !verifyPassword(req.body.password || "", user.password_hash)) {
      return res
        .status(401)
        .render("login", {
          title: "Sign in",
          error: "That password was not recognized.",
          setup: false,
        });
    }
    const token = crypto.randomBytes(32).toString("base64url");
    const csrfSecret = crypto.randomBytes(32).toString("base64url");
    db.prepare(
      "DELETE FROM sessions WHERE expires_at <= CURRENT_TIMESTAMP",
    ).run();
    db.prepare(
      "INSERT INTO sessions (token_hash, user_id, csrf_secret, expires_at) VALUES (?, ?, ?, datetime('now', '+12 hours'))",
    ).run(tokenHash(token), user.id, csrfSecret);
    res.cookie("session", token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      maxAge: 12 * 60 * 60 * 1000,
    });
    res.redirect("/dashboard");
  });

  app.post("/logout", requireAuth, requireCsrf, (req, res) => {
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(
      req.session.token_hash,
    );
    res.clearCookie("session");
    res.redirect("/login");
  });

  app.get("/accounts", requireAuth, (req, res) => {
    const accounts = db
      .prepare("SELECT * FROM accounts WHERE user_id = ? ORDER BY name")
      .all(req.user.id);
    res.render("accounts", { title: "Accounts", accounts });
  });

  app.post("/accounts", requireAuth, requireCsrf, (req, res) => {
    const {
      name,
      type,
      institution,
      websiteUrl,
      username,
      password,
      notes,
      balance,
    } = req.body;
    if (!name?.trim() || !type?.trim())
      return res.status(400).send("Account name and type are required.");
    db.prepare(
      `
      INSERT INTO accounts (user_id, name, type, institution, website_url, username_enc, password_enc, notes_enc, balance_cents)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      req.user.id,
      name.trim(),
      type,
      institution?.trim() || "",
      normalizeExternalUrl(websiteUrl),
      encrypt(username, encryptionKey),
      encrypt(password, encryptionKey),
      encrypt(notes, encryptionKey),
      moneyToCents(balance),
    );
    res.redirect("/accounts");
  });

  app.get("/accounts/:id", requireAuth, (req, res) => {
    const account = db
      .prepare("SELECT * FROM accounts WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    if (!account)
      return res
        .status(404)
        .render("error", {
          title: "Account not found",
          message: "That account is no longer available.",
        });
    const credentials = {
      username: decrypt(account.username_enc, encryptionKey),
      password: decrypt(account.password_enc, encryptionKey),
      notes: decrypt(account.notes_enc, encryptionKey),
    };
    res.set("Cache-Control", "no-store");
    res.render("account-detail", { title: account.name, account, credentials });
  });

  app.post("/accounts/:id/delete", requireAuth, requireCsrf, (req, res) => {
    db.prepare("DELETE FROM accounts WHERE id = ? AND user_id = ?").run(
      req.params.id,
      req.user.id,
    );
    res.redirect("/accounts");
  });

  app.get("/bills", requireAuth, (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month || "")
      ? req.query.month
      : currentMonth();
    const bills = db
      .prepare(
        `
      SELECT bills.*, accounts.name AS account_name, bill_payments.id AS payment_id
      FROM bills
      LEFT JOIN accounts ON accounts.id = bills.account_id
      LEFT JOIN bill_payments ON bill_payments.bill_id = bills.id AND bill_payments.paid_month = ?
      WHERE bills.user_id = ? AND bills.active = 1
      ORDER BY bills.due_day, bills.name
    `,
      )
      .all(month, req.user.id);
    const accounts = db
      .prepare("SELECT id, name FROM accounts WHERE user_id = ? ORDER BY name")
      .all(req.user.id);
    res.render("bills", { title: "Bills", bills, accounts, month });
  });

  app.post("/bills", requireAuth, requireCsrf, (req, res) => {
    const { name, amount, dueDay, category, accountId, websiteUrl, autopay } =
      req.body;
    const day = Number.parseInt(dueDay, 10);
    if (!name?.trim() || !category?.trim() || day < 1 || day > 31)
      return res.status(400).send("Valid bill details are required.");
    db.prepare(
      `
      INSERT INTO bills (user_id, account_id, name, amount_cents, due_day, category, autopay, website_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      req.user.id,
      accountId || null,
      name.trim(),
      moneyToCents(amount),
      day,
      category,
      autopay ? 1 : 0,
      normalizeExternalUrl(websiteUrl),
    );
    res.redirect("/bills");
  });

  app.post("/bills/:id/toggle-paid", requireAuth, requireCsrf, (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.body.month || "")
      ? req.body.month
      : currentMonth();
    const bill = db
      .prepare("SELECT * FROM bills WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user.id);
    if (!bill) return res.status(404).send("Bill not found.");
    const payment = db
      .prepare(
        "SELECT id FROM bill_payments WHERE bill_id = ? AND paid_month = ?",
      )
      .get(bill.id, month);
    if (payment)
      db.prepare("DELETE FROM bill_payments WHERE id = ? AND user_id = ?").run(
        payment.id,
        req.user.id,
      );
    else
      db.prepare(
        "INSERT INTO bill_payments (bill_id, user_id, paid_month, amount_cents) VALUES (?, ?, ?, ?)",
      ).run(bill.id, req.user.id, month, bill.amount_cents);
    res.redirect(`/bills?month=${month}`);
  });

  app.post("/bills/:id/delete", requireAuth, requireCsrf, (req, res) => {
    db.prepare("DELETE FROM bills WHERE id = ? AND user_id = ?").run(
      req.params.id,
      req.user.id,
    );
    res.redirect("/bills");
  });

  app.get("/expenses", requireAuth, (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month || "")
      ? req.query.month
      : currentMonth();
    const expenses = db
      .prepare(
        `
      SELECT expenses.*, accounts.name AS account_name
      FROM expenses LEFT JOIN accounts ON accounts.id = expenses.account_id
      WHERE expenses.user_id = ? AND substr(expenses.spent_on, 1, 7) = ?
      ORDER BY expenses.spent_on DESC, expenses.id DESC
    `,
      )
      .all(req.user.id, month);
    const accounts = db
      .prepare("SELECT id, name FROM accounts WHERE user_id = ? ORDER BY name")
      .all(req.user.id);
    const total = expenses.reduce(
      (sum, expense) => sum + expense.amount_cents,
      0,
    );
    res.render("expenses", {
      title: "Expenses",
      expenses,
      accounts,
      month,
      total,
    });
  });

  app.post("/expenses", requireAuth, requireCsrf, (req, res) => {
    const { spentOn, merchant, category, amount, accountId, notes } = req.body;
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(spentOn || "") ||
      !merchant?.trim() ||
      !category?.trim() ||
      moneyToCents(amount) < 0
    ) {
      return res.status(400).send("Valid expense details are required.");
    }
    db.prepare(
      `
      INSERT INTO expenses (user_id, account_id, spent_on, merchant, category, amount_cents, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      req.user.id,
      accountId || null,
      spentOn,
      merchant.trim(),
      category,
      moneyToCents(amount),
      notes?.trim() || "",
    );
    res.redirect(`/expenses?month=${spentOn.slice(0, 7)}`);
  });

  app.post("/expenses/:id/delete", requireAuth, requireCsrf, (req, res) => {
    db.prepare("DELETE FROM expenses WHERE id = ? AND user_id = ?").run(
      req.params.id,
      req.user.id,
    );
    res.redirect(`/expenses?month=${req.body.month || currentMonth()}`);
  });

  function reportData(userId, month) {
    const categories = db
      .prepare(
        `
      SELECT category, SUM(amount_cents) AS total, COUNT(*) AS count
      FROM expenses WHERE user_id = ? AND substr(spent_on, 1, 7) = ?
      GROUP BY category ORDER BY total DESC
    `,
      )
      .all(userId, month);
    const merchants = db
      .prepare(
        `
      SELECT merchant, SUM(amount_cents) AS total, COUNT(*) AS count
      FROM expenses WHERE user_id = ? AND substr(spent_on, 1, 7) = ?
      GROUP BY merchant ORDER BY total DESC LIMIT 8
    `,
      )
      .all(userId, month);
    const trend = db
      .prepare(
        `
      WITH RECURSIVE months(month, depth) AS (
        SELECT ?, 0 UNION ALL
        SELECT strftime('%Y-%m', month || '-01', '-1 month'), depth + 1 FROM months WHERE depth < 5
      )
      SELECT months.month, COALESCE(SUM(expenses.amount_cents), 0) AS total
      FROM months LEFT JOIN expenses ON expenses.user_id = ? AND substr(expenses.spent_on, 1, 7) = months.month
      GROUP BY months.month ORDER BY months.month
    `,
      )
      .all(month, userId);
    const total = categories.reduce((sum, category) => sum + category.total, 0);
    return { categories, merchants, trend, total };
  }

  app.get("/reports", requireAuth, (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month || "")
      ? req.query.month
      : currentMonth();
    const report = reportData(req.user.id, month);
    const previousDate = new Date(`${month}-01T00:00:00Z`);
    previousDate.setUTCMonth(previousDate.getUTCMonth() - 1);
    const previousMonth = previousDate.toISOString().slice(0, 7);
    const previousTotal = reportData(req.user.id, previousMonth).total;
    const change = previousTotal
      ? Math.round(((report.total - previousTotal) / previousTotal) * 100)
      : null;
    res.render("reports", {
      title: "Reports",
      month,
      previousMonth,
      previousTotal,
      change,
      ...report,
    });
  });

  app.get("/reports/expenses.csv", requireAuth, (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month || "")
      ? req.query.month
      : currentMonth();
    const expenses = db
      .prepare(
        `
      SELECT spent_on, merchant, category, amount_cents, notes
      FROM expenses WHERE user_id = ? AND substr(spent_on, 1, 7) = ? ORDER BY spent_on
    `,
      )
      .all(req.user.id, month);
    const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
    const rows = [
      ["Date", "Merchant", "Category", "Amount", "Notes"],
      ...expenses.map((expense) => [
        expense.spent_on,
        expense.merchant,
        expense.category,
        (expense.amount_cents / 100).toFixed(2),
        expense.notes,
      ]),
    ];
    res
      .type("text/csv")
      .attachment(`expenses-${month}.csv`)
      .send(rows.map((row) => row.map(quote).join(",")).join("\r\n"));
  });

  app.get("/dashboard", requireAuth, (req, res) => {
    const month = currentMonth();
    const accountSummary = db
      .prepare(
        "SELECT COUNT(*) AS count, COALESCE(SUM(balance_cents), 0) AS total FROM accounts WHERE user_id = ?",
      )
      .get(req.user.id);
    const expenseSummary = db
      .prepare(
        "SELECT COUNT(*) AS count, COALESCE(SUM(amount_cents), 0) AS total FROM expenses WHERE user_id = ? AND substr(spent_on, 1, 7) = ?",
      )
      .get(req.user.id, month);
    const billSummary = db
      .prepare(
        `
      SELECT COUNT(*) AS count, COALESCE(SUM(bills.amount_cents), 0) AS total
      FROM bills LEFT JOIN bill_payments ON bill_payments.bill_id = bills.id AND bill_payments.paid_month = ?
      WHERE bills.user_id = ? AND bills.active = 1 AND bill_payments.id IS NULL
    `,
      )
      .get(month, req.user.id);
    const recentExpenses = db
      .prepare(
        "SELECT * FROM expenses WHERE user_id = ? ORDER BY spent_on DESC, id DESC LIMIT 5",
      )
      .all(req.user.id);
    const upcomingBills = db
      .prepare(
        `
      SELECT bills.*, bill_payments.id AS payment_id FROM bills
      LEFT JOIN bill_payments ON bill_payments.bill_id = bills.id AND bill_payments.paid_month = ?
      WHERE bills.user_id = ? AND bills.active = 1 ORDER BY payment_id, due_day LIMIT 5
    `,
      )
      .all(month, req.user.id);
    const topCategory = db
      .prepare(
        `
      SELECT category, SUM(amount_cents) AS total FROM expenses
      WHERE user_id = ? AND substr(spent_on, 1, 7) = ? GROUP BY category ORDER BY total DESC LIMIT 1
    `,
      )
      .get(req.user.id, month);
    res.render("dashboard", {
      title: "Overview",
      month,
      accountSummary,
      expenseSummary,
      billSummary,
      recentExpenses,
      upcomingBills,
      topCategory,
    });
  });

  app.use((req, res) =>
    res
      .status(404)
      .render("error", {
        title: "Page not found",
        message: "That page does not exist.",
      }),
  );
  app.use((error, req, res, next) => {
    console.error(error);
    if (res.headersSent) return next(error);
    res
      .status(500)
      .render("error", {
        title: "Something went wrong",
        message: "The request could not be completed.",
      });
  });

  app.locals.db = db;
  app.locals.encryptionKey = encryptionKey;
  return app;
}

module.exports = { createApp };
