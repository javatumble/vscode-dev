const path = require("node:path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { openDatabase, migrate } = require("./db");
const { csrfProtection } = require("./middleware/security");
const { SQLiteSessionStore } = require("./middleware/session-store");
const { formatMoney } = require("./services/money");

function createApp(options = {}) {
  if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is required in production.");
  }
  const app = express();
  const db = options.db || openDatabase();
  migrate(db);
  app.locals.db = db;
  app.locals.formatMoney = formatMoney;
  app.locals.formatDate = (value) =>
    value
      ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(
          new Date(`${value}T12:00:00`),
        )
      : "Not set";
  app.locals.prettyStatus = (value) =>
    String(value)
      .replaceAll("_", " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());

  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "script-src": ["'self'"],
          "img-src": ["'self'", "data:"],
        },
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(
    express.static(path.join(__dirname, "public"), {
      maxAge: process.env.NODE_ENV === "production" ? "1d" : 0,
    }),
  );
  app.use(
    session({
      name: "hearth.sid",
      secret:
        process.env.SESSION_SECRET || "development-only-change-this-secret",
      store: new SQLiteSessionStore(db),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 1000 * 60 * 60 * 12,
      },
    }),
  );
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: options.rateLimit || 300,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  app.use((req, res, next) => {
    res.locals.currentUser = req.session.userId
      ? { id: req.session.userId, name: req.session.userName }
      : null;
    next();
  });
  app.use(csrfProtection);

  app.get("/health", (req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unhealthy" });
    }
  });
  app.use(require("./routes/auth"));
  app.use(require("./routes/projects"));
  app.use((req, res) =>
    res
      .status(404)
      .render("error", {
        title: "Not found",
        message: "That page does not exist.",
      }),
  );
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error(error);
    res
      .status(error.status || 500)
      .render("error", {
        title: error.status === 403 ? "Access denied" : "Something went wrong",
        message: error.status
          ? error.message
          : "The request could not be completed.",
      });
  });
  return app;
}

module.exports = { createApp };
