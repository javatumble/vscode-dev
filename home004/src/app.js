const crypto = require("node:crypto");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { DateTime } = require("luxon");
const { parse } = require("csv-parse/sync");
const { stringify } = require("csv-stringify/sync");
const { openDatabase } = require("./db/database");
const { SQLiteSessionStore } = require("./security/session-store");
const { hashPassword, verifyPassword } = require("./security/passwords");
const { aggregateUsage, buildIntervals } = require("./services/usage");
const { estimateCost } = require("./services/costs");
const { detectAnomalies } = require("./services/anomalies");

function createApp(options = {}) {
  const database = options.database || openDatabase();
  const app = express();
  const sessionSecret = options.sessionSecret || process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production" && !sessionSecret) {
    throw new Error("SESSION_SECRET is required in production");
  }
  app.locals.database = database;
  if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.set("view engine", "ejs");
  app.set("views", `${__dirname}/views`);
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { "script-src": ["'self'"] } },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  app.use(express.text({ type: ["text/csv"], limit: "2mb" }));
  app.use(
    express.static(`${__dirname}/public`, {
      maxAge: process.env.NODE_ENV === "production" ? "1h" : 0,
    }),
  );
  app.use(
    session({
      store: new SQLiteSessionStore(database),
      name: "utility.sid",
      secret: sessionSecret || "development-only-change-me",
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 86400000,
      },
    }),
  );

  app.get("/health", (request, response) => {
    try {
      database.prepare("SELECT 1").get();
      response.json({ status: "ok" });
    } catch {
      response.status(503).json({ status: "unavailable" });
    }
  });

  app.use((request, response, next) => {
    if (!request.session.csrfToken)
      request.session.csrfToken = crypto.randomBytes(24).toString("hex");
    response.locals.csrfToken = request.session.csrfToken;
    response.locals.user = request.session.user || null;
    response.locals.flash = request.session.flash || null;
    delete request.session.flash;
    next();
  });
  app.use((request, response, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();
    const supplied = request.get("x-csrf-token") || request.body?._csrf;
    if (!supplied || supplied !== request.session.csrfToken)
      return response.status(403).send("Invalid CSRF token");
    next();
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const requireAuth = (request, response, next) =>
    request.session.user ? next() : response.redirect("/login");
  const setFlash = (request, type, message) => {
    request.session.flash = { type, message };
  };
  const getMeter = (meterId, householdId) =>
    database
      .prepare(
        `
    SELECT meters.*, households.timezone, households.currency
    FROM meters JOIN households ON households.id = meters.household_id
    WHERE meters.id = ? AND meters.household_id = ?
  `,
      )
      .get(meterId, householdId);

  app.get("/", (request, response) =>
    response.redirect(request.session.user ? "/dashboard" : "/login"),
  );
  app.get("/login", (request, response) =>
    response.render("auth", { mode: "login", title: "Sign in" }),
  );
  app.get("/register", (request, response) =>
    response.render("auth", { mode: "register", title: "Create household" }),
  );

  app.post("/register", authLimiter, async (request, response, next) => {
    try {
      const {
        householdName,
        email,
        password,
        timezone = "UTC",
        currency = "USD",
      } = request.body;
      if (
        !householdName?.trim() ||
        !/^\S+@\S+\.\S+$/.test(email || "") ||
        password?.length < 10 ||
        !DateTime.local().setZone(timezone).isValid
      ) {
        setFlash(
          request,
          "error",
          "Enter a household, valid email and timezone, and a password of at least 10 characters.",
        );
        return response.redirect("/register");
      }
      const passwordHash = await hashPassword(password);
      const user = database.transaction(() => {
        const household = database
          .prepare(
            "INSERT INTO households (name, timezone, currency) VALUES (?, ?, ?)",
          )
          .run(householdName.trim(), timezone, currency.toUpperCase());
        const result = database
          .prepare(
            "INSERT INTO users (household_id, email, password_hash) VALUES (?, ?, ?)",
          )
          .run(
            household.lastInsertRowid,
            email.trim().toLowerCase(),
            passwordHash,
          );
        return {
          id: Number(result.lastInsertRowid),
          householdId: Number(household.lastInsertRowid),
          email: email.trim().toLowerCase(),
        };
      })();
      request.session.user = user;
      response.redirect("/dashboard");
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        setFlash(request, "error", "That email is already registered.");
        return response.redirect("/register");
      }
      next(error);
    }
  });

  app.post("/login", authLimiter, async (request, response, next) => {
    try {
      const user = database
        .prepare("SELECT * FROM users WHERE email = ?")
        .get((request.body.email || "").trim().toLowerCase());
      if (
        !user ||
        !(await verifyPassword(request.body.password || "", user.password_hash))
      ) {
        setFlash(request, "error", "Email or password was not recognized.");
        return response.redirect("/login");
      }
      request.session.user = {
        id: user.id,
        householdId: user.household_id,
        email: user.email,
      };
      response.redirect("/dashboard");
    } catch (error) {
      next(error);
    }
  });

  app.post("/logout", requireAuth, (request, response, next) =>
    request.session.destroy((error) =>
      error ? next(error) : response.redirect("/login"),
    ),
  );

  app.get("/dashboard", requireAuth, (request, response) => {
    const household = database
      .prepare("SELECT * FROM households WHERE id = ?")
      .get(request.session.user.householdId);
    const meters = database
      .prepare(
        `
      SELECT meters.*, (SELECT value FROM readings WHERE meter_id = meters.id ORDER BY recorded_at DESC LIMIT 1) latest_value,
        (SELECT recorded_at FROM readings WHERE meter_id = meters.id ORDER BY recorded_at DESC LIMIT 1) latest_at
      FROM meters WHERE household_id = ? ORDER BY name
    `,
      )
      .all(household.id);
    response.render("dashboard", {
      title: "Meter overview",
      household,
      meters,
    });
  });

  app.post("/meters", requireAuth, (request, response, next) => {
    try {
      const { name, utility, unit } = request.body;
      const rollover =
        request.body.rolloverValue === ""
          ? null
          : Number(request.body.rolloverValue);
      if (
        !name?.trim() ||
        !["electricity", "gas", "water"].includes(utility) ||
        !unit?.trim() ||
        (rollover != null && !(rollover > 0))
      ) {
        setFlash(
          request,
          "error",
          "Enter a name, utility, unit, and optional positive rollover value.",
        );
        return response.redirect("/dashboard");
      }
      const meterId = database.transaction(() => {
        const result = database
          .prepare(
            "INSERT INTO meters (household_id, name, utility, unit, rollover_value) VALUES (?, ?, ?, ?, ?)",
          )
          .run(
            request.session.user.householdId,
            name.trim(),
            utility,
            unit.trim(),
            rollover,
          );
        database
          .prepare("INSERT INTO anomaly_rules (meter_id) VALUES (?)")
          .run(result.lastInsertRowid);
        return result.lastInsertRowid;
      })();
      response.redirect(`/meters/${meterId}`);
    } catch (error) {
      next(error);
    }
  });

  app.get("/meters/:id", requireAuth, (request, response) => {
    const meter = getMeter(request.params.id, request.session.user.householdId);
    if (!meter)
      return response
        .status(404)
        .render("error", { title: "Not found", message: "Meter not found." });
    const readings = database
      .prepare("SELECT * FROM readings WHERE meter_id = ? ORDER BY recorded_at")
      .all(meter.id);
    const tariffs = database
      .prepare("SELECT * FROM tariffs WHERE meter_id = ? ORDER BY effective_at")
      .all(meter.id);
    const rule = database
      .prepare("SELECT * FROM anomaly_rules WHERE meter_id = ?")
      .get(meter.id);
    const serviceReadings = readings.map((row) => ({
      value: row.value,
      recordedAt: row.recorded_at,
      eventType: row.event_type,
    }));
    const period = request.query.period === "monthly" ? "monthly" : "daily";
    const usage = aggregateUsage(serviceReadings, {
      timezone: meter.timezone,
      period,
      rolloverValue: meter.rollover_value,
    });
    const daily =
      period === "daily"
        ? usage
        : aggregateUsage(serviceReadings, {
            timezone: meter.timezone,
            rolloverValue: meter.rollover_value,
          });
    const cost = estimateCost(
      buildIntervals(serviceReadings, meter.rollover_value),
      tariffs.map((row) => ({ rate: row.rate, effectiveAt: row.effective_at })),
    );
    const anomalies = detectAnomalies(
      daily,
      {
        baselineDays: rule.baseline_days,
        spikeMultiplier: rule.spike_multiplier,
        minimumUsage: rule.minimum_usage,
        leakDays: rule.leak_days,
      },
      meter.utility,
    );
    response.render("meter", {
      title: meter.name,
      meter,
      readings: [...readings].reverse(),
      tariffs: [...tariffs].reverse(),
      rule,
      period,
      usage,
      cost,
      anomalies,
    });
  });

  function normalizeReading(body, timezone) {
    const value = Number(body.value);
    const recorded = DateTime.fromISO(body.recordedAt || body.recorded_at, {
      zone: timezone,
    });
    const eventType = body.eventType || body.event_type || "normal";
    if (
      !(value >= 0) ||
      !recorded.isValid ||
      !["normal", "rollover", "replacement"].includes(eventType)
    )
      throw new Error("Invalid reading");
    return {
      value,
      recordedAt: recorded.toUTC().toISO(),
      eventType,
      note: (body.note || "").trim().slice(0, 500),
    };
  }

  function insertReadings(meter, inputs) {
    database.transaction(() => {
      const pending = inputs
        .map((input) => normalizeReading(input, meter.timezone))
        .sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
      const all = database
        .prepare(
          "SELECT value, recorded_at recordedAt, event_type eventType FROM readings WHERE meter_id = ?",
        )
        .all(meter.id)
        .concat(pending);
      buildIntervals(all, meter.rollover_value);
      const statement = database.prepare(
        "INSERT INTO readings (meter_id, value, recorded_at, event_type, note) VALUES (?, ?, ?, ?, ?)",
      );
      for (const row of pending)
        statement.run(
          meter.id,
          row.value,
          row.recordedAt,
          row.eventType,
          row.note,
        );
    })();
  }

  app.post("/meters/:id/readings", requireAuth, (request, response) => {
    const meter = getMeter(request.params.id, request.session.user.householdId);
    if (!meter) return response.sendStatus(404);
    try {
      insertReadings(meter, [request.body]);
      setFlash(request, "success", "Reading recorded.");
    } catch (error) {
      setFlash(
        request,
        "error",
        error.message.includes("decrease")
          ? error.message
          : "The reading could not be recorded.",
      );
    }
    response.redirect(`/meters/${meter.id}`);
  });

  app.post("/meters/:id/tariffs", requireAuth, (request, response) => {
    const meter = getMeter(request.params.id, request.session.user.householdId);
    if (!meter) return response.sendStatus(404);
    const rate = Number(request.body.rate);
    const effective = DateTime.fromISO(request.body.effectiveAt, {
      zone: meter.timezone,
    });
    if (!(rate >= 0) || !effective.isValid)
      setFlash(
        request,
        "error",
        "Enter a non-negative rate and valid effective time.",
      );
    else {
      database
        .prepare(
          "INSERT INTO tariffs (meter_id, rate, effective_at) VALUES (?, ?, ?)",
        )
        .run(meter.id, rate, effective.toUTC().toISO());
      setFlash(request, "success", "Tariff added.");
    }
    response.redirect(`/meters/${meter.id}`);
  });

  app.post("/meters/:id/rules", requireAuth, (request, response) => {
    const meter = getMeter(request.params.id, request.session.user.householdId);
    if (!meter) return response.sendStatus(404);
    const values = [
      Number(request.body.baselineDays),
      Number(request.body.spikeMultiplier),
      Number(request.body.minimumUsage),
      Number(request.body.leakDays),
    ];
    if (
      values.some((value) => !Number.isFinite(value)) ||
      values[0] < 3 ||
      values[1] < 1 ||
      values[2] < 0 ||
      values[3] < 2
    ) {
      setFlash(
        request,
        "error",
        "Rule values are outside their allowed ranges.",
      );
    } else {
      database
        .prepare(
          "UPDATE anomaly_rules SET baseline_days = ?, spike_multiplier = ?, minimum_usage = ?, leak_days = ? WHERE meter_id = ?",
        )
        .run(...values, meter.id);
      setFlash(request, "success", "Detection rules updated.");
    }
    response.redirect(`/meters/${meter.id}`);
  });

  app.get("/meters/:id/export.csv", requireAuth, (request, response) => {
    const meter = getMeter(request.params.id, request.session.user.householdId);
    if (!meter) return response.sendStatus(404);
    const rows = database
      .prepare(
        "SELECT recorded_at, value, event_type, note FROM readings WHERE meter_id = ? ORDER BY recorded_at",
      )
      .all(meter.id);
    response
      .attachment(
        `${meter.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-readings.csv`,
      )
      .type("text/csv")
      .send(stringify(rows, { header: true }));
  });

  app.post("/meters/:id/import", requireAuth, (request, response) => {
    const meter = getMeter(request.params.id, request.session.user.householdId);
    if (!meter) return response.sendStatus(404);
    try {
      const csv =
        typeof request.body === "string" ? request.body : request.body.csv;
      const rows = parse(csv, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
      });
      if (!rows.length || rows.length > 5000)
        throw new Error("CSV must contain 1 to 5000 rows");
      insertReadings(meter, rows);
      setFlash(request, "success", `${rows.length} readings imported.`);
    } catch (error) {
      setFlash(request, "error", `Import failed: ${error.message}`);
    }
    response.redirect(`/meters/${meter.id}`);
  });

  app.use((request, response) =>
    response
      .status(404)
      .render("error", {
        title: "Not found",
        message: "That page does not exist.",
      }),
  );
  app.use((error, request, response, next) => {
    console.error(error);
    if (response.headersSent) return next(error);
    response
      .status(500)
      .render("error", {
        title: "Server error",
        message: "The request could not be completed.",
      });
  });
  return app;
}

module.exports = { createApp };
