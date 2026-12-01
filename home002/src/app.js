const path = require("node:path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { SQLiteSessionStore } = require("./security/sqliteSessionStore");
const { csrfProtection } = require("./security/csrf");
const { authRouter } = require("./routes/auth");
const { pantryRouter } = require("./routes/pantry");
const { formatQuantity } = require("./utils/values");

function createApp(db, options = {}) {
  const app = express();
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.disable("x-powered-by");
  if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "script-src": ["'self'"],
          "style-src": ["'self'"],
          "img-src": ["'self'", "data:"],
        },
      },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "50kb" }));
  app.use(express.json({ limit: "50kb" }));
  app.use(
    express.static(path.join(__dirname, "public"), {
      maxAge: options.test ? 0 : "1d",
    }),
  );
  app.use(
    session({
      name: "pantry.sid",
      store: new SQLiteSessionStore(db),
      secret:
        options.sessionSecret ||
        process.env.SESSION_SECRET ||
        "development-only-change-me",
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 7 * 86400000,
      },
    }),
  );
  if (!options.disableRateLimit)
    app.use(
      rateLimit({
        windowMs: 15 * 60000,
        limit: 300,
        standardHeaders: "draft-7",
        legacyHeaders: false,
      }),
    );
  app.use((req, res, next) => {
    res.locals.user = req.session.userId ? { id: req.session.userId } : null;
    res.locals.path = req.path;
    res.locals.notice = req.query.notice;
    res.locals.error = null;
    res.locals.formatQuantity = formatQuantity;
    res.locals.formatMoney = (cents) =>
      new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: process.env.CURRENCY || "USD",
      }).format(cents / 100);
    res.locals.newKey = () => require("node:crypto").randomUUID();
    next();
  });
  app.get("/health", (req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.use(csrfProtection);
  app.use(authRouter(db));
  app.use((req, res, next) =>
    req.session.userId && req.session.householdId
      ? next()
      : res.redirect("/login"),
  );
  app.use(pantryRouter(db));
  app.use((req, res) =>
    res
      .status(404)
      .render("error", {
        title: "Page not found",
        message: "The page you requested does not exist.",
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
  return app;
}

module.exports = { createApp };
