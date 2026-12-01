const path = require("node:path");
const crypto = require("node:crypto");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const SQLiteStoreFactory = require("connect-sqlite3");
const { parse } = require("csv-parse/sync");
const { openDatabase, migrate } = require("./db");
const { hashPassword, verifyPassword } = require("./domain/password");
const { parseMoney, formatMoney } = require("./domain/money");
const { csrfProtection } = require("./middleware/csrf");
const { createLedger } = require("./services/ledger");

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isoToday() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function createApp(options = {}) {
  const app = express();
  const db = options.db || openDatabase();
  migrate(db);
  const ledger = createLedger(db);
  const SQLiteStore = SQLiteStoreFactory(session);
  const sessionOptions = {
    secret:
      options.sessionSecret ||
      process.env.SESSION_SECRET ||
      crypto.randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    name: "household.sid",
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 12,
    },
  };
  if (!options.memorySessions) {
    sessionOptions.store = new SQLiteStore({
      db: "sessions.db",
      dir: path.dirname(
        process.env.DATABASE_PATH ||
          path.join(process.cwd(), "data", "household.db"),
      ),
    });
  }

  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          scriptSrc: ["'self'"],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
          ],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
        },
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "200kb" }));
  app.use(express.json({ limit: "50kb" }));
  app.use(express.static(path.join(__dirname, "public"), { maxAge: "1d" }));
  app.use(session(sessionOptions));
  app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    res.locals.notice = req.session.notice || null;
    delete req.session.notice;
    res.locals.formatMoney = formatMoney;
    next();
  });
  app.use(csrfProtection);

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: options.authRateLimit || 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
  const requireAuth = (req, res, next) =>
    req.session.user ? next() : res.redirect("/login");

  app.get("/health", (req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.get("/login", (req, res) =>
    res.render("login", { title: "Sign in", error: null }),
  );
  app.post("/login", authLimiter, async (req, res) => {
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(
      String(req.body.email || "")
        .trim()
        .toLowerCase(),
    );
    if (
      !user ||
      !(await verifyPassword(
        String(req.body.password || ""),
        user.password_hash,
      ))
    ) {
      return res
        .status(401)
        .render("login", {
          title: "Sign in",
          error: "Email or password is incorrect.",
        });
    }
    req.session.regenerate((error) => {
      if (error)
        return res
          .status(500)
          .render("error", {
            title: "Sign-in failed",
            message: "Please try again.",
          });
      req.session.user = {
        id: user.id,
        householdId: user.household_id,
        name: user.name,
        role: user.role,
      };
      res.redirect("/");
    });
  });

  app.get("/register", (req, res) =>
    res.render("register", { title: "Create household", error: null }),
  );
  app.post("/register", authLimiter, async (req, res) => {
    const name = String(req.body.name || "").trim();
    const householdName = String(req.body.householdName || "").trim();
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const password = String(req.body.password || "");
    if (
      !name ||
      !householdName ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      password.length < 10
    ) {
      return res
        .status(422)
        .render("register", {
          title: "Create household",
          error: "Complete every field; passwords need at least 10 characters.",
        });
    }
    if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(email)) {
      return res
        .status(409)
        .render("register", {
          title: "Create household",
          error: "That email is already registered.",
        });
    }
    const passwordHash = await hashPassword(password);
    const create = db.transaction(() => {
      const householdId = db
        .prepare("INSERT INTO households (name) VALUES (?)")
        .run(householdName).lastInsertRowid;
      const userId = db
        .prepare(
          "INSERT INTO users (household_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'owner')",
        )
        .run(householdId, name, email, passwordHash).lastInsertRowid;
      db.prepare("INSERT INTO members (household_id, name) VALUES (?, ?)").run(
        householdId,
        name,
      );
      for (const [category, color] of [
        ["Housing", "#397367"],
        ["Utilities", "#D17B49"],
        ["Income", "#2F6B9A"],
        ["Other", "#766C7F"],
      ]) {
        db.prepare(
          "INSERT INTO categories (household_id, name, color) VALUES (?, ?, ?)",
        ).run(householdId, category, color);
      }
      return { householdId, userId };
    });
    const created = create();
    req.session.regenerate((error) => {
      if (error)
        return res
          .status(500)
          .render("error", {
            title: "Registration failed",
            message: "Please try again.",
          });
      req.session.user = {
        id: created.userId,
        householdId: created.householdId,
        name,
        role: "owner",
      };
      res.redirect("/");
    });
  });

  app.post("/logout", requireAuth, (req, res) =>
    req.session.destroy(() => res.redirect("/login")),
  );

  app.get("/", requireAuth, (req, res) => {
    const { householdId } = req.session.user;
    const today = isoToday();
    const end = addDays(today, 89);
    const occurrences = ledger.forecast(householdId, addDays(today, -31), end);
    const upcoming = occurrences
      .filter((item) => item.date >= today && !item.paid)
      .slice(0, 8);
    const overdue = occurrences.filter(
      (item) => item.kind === "bill" && item.date < today && !item.paid,
    );
    const forecast = occurrences.filter((item) => item.date >= today);
    const month = today.slice(0, 7);
    const monthly = occurrences
      .filter((item) => item.date.startsWith(month))
      .reduce(
        (totals, item) => {
          totals[item.kind] += item.amount_minor;
          return totals;
        },
        { bill: 0, income: 0 },
      );
    const household = db
      .prepare("SELECT * FROM households WHERE id = ?")
      .get(householdId);
    const members = db
      .prepare(
        "SELECT * FROM members WHERE household_id = ? AND active = 1 ORDER BY name",
      )
      .all(householdId);
    const categories = db
      .prepare("SELECT * FROM categories WHERE household_id = ? ORDER BY name")
      .all(householdId);
    const entries = ledger.entriesForHousehold(householdId);
    const splits = db
      .prepare(
        `SELECT s.* FROM entry_splits s JOIN entries e ON e.id = s.entry_id
      WHERE e.household_id = ? ORDER BY s.entry_id, s.member_id`,
      )
      .all(householdId);
    const payments = db
      .prepare(
        `SELECT p.*, e.name AS entry_name, m.name AS member_name
      FROM payments p JOIN entries e ON e.id = p.entry_id LEFT JOIN members m ON m.id = p.member_id
      WHERE p.household_id = ? ORDER BY p.paid_date DESC, p.id DESC LIMIT 20`,
      )
      .all(householdId);
    res.render("dashboard", {
      title: "Household outlook",
      household,
      today,
      end,
      upcoming,
      overdue,
      forecast,
      monthly,
      members,
      categories,
      entries,
      splits,
      payments,
    });
  });

  app.post("/members", requireAuth, (req, res) => {
    const name = String(req.body.name || "").trim();
    if (!name || name.length > 80)
      return res
        .status(422)
        .render("error", {
          title: "Invalid member",
          message: "Enter a member name.",
        });
    const result = db
      .prepare("INSERT INTO members (household_id, name) VALUES (?, ?)")
      .run(req.session.user.householdId, name);
    db.prepare(
      "INSERT INTO audit_events (household_id, actor_user_id, action, entity_type, entity_id) VALUES (?, ?, 'member.created', 'member', ?)",
    ).run(
      req.session.user.householdId,
      req.session.user.id,
      result.lastInsertRowid,
    );
    req.session.notice = "Household member added.";
    res.redirect("/");
  });

  app.post("/entries", requireAuth, (req, res) => {
    const householdId = req.session.user.householdId;
    const name = String(req.body.name || "").trim();
    const recurrence = String(req.body.recurrence || "monthly");
    const startDate = String(req.body.startDate || "");
    let amountMinor;
    try {
      amountMinor = parseMoney(req.body.amount);
    } catch (error) {
      return res
        .status(422)
        .render("error", { title: "Invalid entry", message: error.message });
    }
    if (
      !name ||
      amountMinor < 0 ||
      !ISO_DATE.test(startDate) ||
      !["monthly", "last_day", "weekly", "once"].includes(recurrence)
    ) {
      return res
        .status(422)
        .render("error", {
          title: "Invalid entry",
          message: "Check the name, amount, date, and schedule.",
        });
    }
    const category = db
      .prepare("SELECT id FROM categories WHERE id = ? AND household_id = ?")
      .get(Number(req.body.categoryId), householdId);
    const start = new Date(`${startDate}T00:00:00Z`);
    const result = db
      .prepare(
        `INSERT INTO entries
      (household_id, category_id, name, kind, amount_minor, variable, autopay, recurrence, start_date, day_of_month, weekday)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        householdId,
        category?.id || null,
        name,
        req.body.kind === "income" ? "income" : "bill",
        amountMinor,
        req.body.variable === "on" ? 1 : 0,
        req.body.autopay === "on" ? 1 : 0,
        recurrence,
        startDate,
        recurrence === "monthly" ? start.getUTCDate() : null,
        recurrence === "weekly" ? start.getUTCDay() : null,
      );
    const members = db
      .prepare(
        "SELECT id FROM members WHERE household_id = ? AND active = 1 ORDER BY id",
      )
      .all(householdId);
    if (req.body.kind !== "income" && members.length) {
      const base = Math.floor(10000 / members.length);
      const insert = db.prepare(
        "INSERT INTO entry_splits (entry_id, member_id, basis_points) VALUES (?, ?, ?)",
      );
      members.forEach((member, index) =>
        insert.run(
          result.lastInsertRowid,
          member.id,
          base + (index < 10000 - base * members.length ? 1 : 0),
        ),
      );
    }
    db.prepare(
      "INSERT INTO audit_events (household_id, actor_user_id, action, entity_type, entity_id) VALUES (?, ?, 'entry.created', 'entry', ?)",
    ).run(householdId, req.session.user.id, result.lastInsertRowid);
    req.session.notice = "Entry added.";
    res.redirect("/");
  });

  app.post("/entries/:id/splits", requireAuth, (req, res) => {
    const householdId = req.session.user.householdId;
    const entry = db
      .prepare(
        "SELECT id FROM entries WHERE id = ? AND household_id = ? AND kind = 'bill'",
      )
      .get(Number(req.params.id), householdId);
    if (!entry)
      return res
        .status(404)
        .render("error", {
          title: "Bill not found",
          message: "The requested bill is not in this household.",
        });
    const members = db
      .prepare(
        "SELECT id FROM members WHERE household_id = ? AND active = 1 ORDER BY id",
      )
      .all(householdId);
    let splits;
    try {
      splits = members.map((member) => {
        const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(
          String(req.body[`member_${member.id}`] || "").trim(),
        );
        if (!match)
          throw new Error(
            "Use percentages with no more than two decimal places.",
          );
        return {
          memberId: member.id,
          basisPoints:
            Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0")),
        };
      });
      if (
        splits.some((split) => split.basisPoints > 10000) ||
        splits.reduce((sum, split) => sum + split.basisPoints, 0) !== 10000
      ) {
        throw new Error("Split percentages must total exactly 100%.");
      }
    } catch (error) {
      return res
        .status(422)
        .render("error", { title: "Invalid split", message: error.message });
    }
    db.transaction(() => {
      db.prepare("DELETE FROM entry_splits WHERE entry_id = ?").run(entry.id);
      const insert = db.prepare(
        "INSERT INTO entry_splits (entry_id, member_id, basis_points) VALUES (?, ?, ?)",
      );
      splits.forEach((split) =>
        insert.run(entry.id, split.memberId, split.basisPoints),
      );
      db.prepare(
        `INSERT INTO audit_events (household_id, actor_user_id, action, entity_type, entity_id, details_json)
        VALUES (?, ?, 'entry.splits_updated', 'entry', ?, ?)`,
      ).run(householdId, req.session.user.id, entry.id, JSON.stringify(splits));
    })();
    req.session.notice = "Expense split updated.";
    res.redirect("/");
  });

  app.post("/payments", requireAuth, (req, res) => {
    let amountMinor;
    try {
      amountMinor = parseMoney(req.body.amount);
    } catch (error) {
      return res
        .status(422)
        .render("error", { title: "Invalid payment", message: error.message });
    }
    if (
      amountMinor < 0 ||
      !ISO_DATE.test(req.body.occurrenceDate || "") ||
      !ISO_DATE.test(req.body.paidDate || "")
    ) {
      return res
        .status(422)
        .render("error", {
          title: "Invalid payment",
          message: "Check the amount and dates.",
        });
    }
    const member = db
      .prepare("SELECT id FROM members WHERE id = ? AND household_id = ?")
      .get(Number(req.body.memberId), req.session.user.householdId);
    try {
      ledger.recordPayment(req.session.user.householdId, req.session.user.id, {
        entryId: Number(req.body.entryId),
        memberId: member?.id || null,
        occurrenceDate: req.body.occurrenceDate,
        paidDate: req.body.paidDate,
        amountMinor,
        note: String(req.body.note || "").slice(0, 500),
      });
    } catch (error) {
      return res
        .status(409)
        .render("error", {
          title: "Payment not recorded",
          message: error.message,
        });
    }
    req.session.notice = "Payment recorded with an audit event.";
    res.redirect("/");
  });

  app.get("/reports/monthly", requireAuth, (req, res) => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month || "")
      ? req.query.month
      : isoToday().slice(0, 7);
    const start = `${month}-01`;
    const end =
      addDays(`${month}-28`, 7).slice(0, 7) === month
        ? addDays(`${month}-28`, 3)
        : addDays(`${month}-28`, 4);
    const occurrences = ledger
      .forecast(req.session.user.householdId, start, end)
      .filter((item) => item.date.startsWith(month));
    const household = db
      .prepare("SELECT * FROM households WHERE id = ?")
      .get(req.session.user.householdId);
    res.render("report", {
      title: "Monthly report",
      household,
      month,
      occurrences,
    });
  });

  app.get("/export.csv", requireAuth, (req, res) => {
    const rows = ledger.entriesForHousehold(req.session.user.householdId);
    const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csv = [
      "name,kind,amount_minor,recurrence,start_date,autopay,variable,category",
      ...rows.map((row) =>
        [
          row.name,
          row.kind,
          row.amount_minor,
          row.recurrence,
          row.start_date,
          row.autopay,
          row.variable,
          row.category_name,
        ]
          .map(escape)
          .join(","),
      ),
    ].join("\r\n");
    res.type("text/csv").attachment("household-entries.csv").send(csv);
  });

  app.post("/import.csv", requireAuth, (req, res) => {
    let rows;
    try {
      rows = parse(String(req.body.csv || ""), {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      });
    } catch {
      return res
        .status(422)
        .render("error", {
          title: "CSV import failed",
          message: "The CSV could not be parsed.",
        });
    }
    const householdId = req.session.user.householdId;
    const insert =
      db.prepare(`INSERT INTO entries (household_id, name, kind, amount_minor, recurrence, start_date, day_of_month, weekday, autopay, variable)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    try {
      db.transaction(() =>
        rows.forEach((row) => {
          const recurrence = ["monthly", "last_day", "weekly", "once"].includes(
            row.recurrence,
          )
            ? row.recurrence
            : "once";
          if (!row.name || !ISO_DATE.test(row.start_date || ""))
            throw new Error("Each row needs a name and ISO start_date.");
          const date = new Date(`${row.start_date}T00:00:00Z`);
          const amountMinor =
            row.amount_minor !== undefined
              ? Number(row.amount_minor)
              : parseMoney(row.amount);
          if (!Number.isSafeInteger(amountMinor) || amountMinor < 0)
            throw new Error(
              "Amounts must be non-negative integer minor units.",
            );
          insert.run(
            householdId,
            row.name,
            row.kind === "income" ? "income" : "bill",
            amountMinor,
            recurrence,
            row.start_date,
            recurrence === "monthly" ? date.getUTCDate() : null,
            recurrence === "weekly" ? date.getUTCDay() : null,
            ["1", "true"].includes(String(row.autopay).toLowerCase()) ? 1 : 0,
            ["1", "true"].includes(String(row.variable).toLowerCase()) ? 1 : 0,
          );
        }),
      )();
    } catch (error) {
      return res
        .status(422)
        .render("error", {
          title: "CSV import failed",
          message: error.message,
        });
    }
    req.session.notice = `${rows.length} entries imported.`;
    res.redirect("/");
  });

  app.use((req, res) =>
    res
      .status(404)
      .render("error", {
        title: "Not found",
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
  return app;
}

module.exports = { createApp };
