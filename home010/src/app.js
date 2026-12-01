const path = require("node:path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const config = require("./config");
const { csrfProtection } = require("./security/csrf");
const { SQLiteSessionStore } = require("./security/session-store");
const { createAuthRouter } = require("./routes/auth");
const { createPlannerRouter } = require("./routes/planner");

function createApp(db) {
  const app = express();
  app.disable("x-powered-by");
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { "script-src": ["'self'"] } },
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 180,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h" }));
  app.use(
    session({
      name: "continuity.sid",
      secret: config.sessionSecret,
      store: new SQLiteSessionStore(db),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "strict",
        secure: config.secureCookies,
        maxAge: 8 * 60 * 60 * 1000,
      },
    }),
  );
  app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    res.locals.path = req.path;
    next();
  });
  app.use(csrfProtection);
  app.get("/health", (req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  app.use(createAuthRouter(db));
  app.use(createPlannerRouter(db));
  app.use((req, res) =>
    res
      .status(404)
      .render("error", {
        title: "Page not found",
        message: "That page does not exist.",
      }),
  );
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const validation = error.name === "ZodError";
    console.error(error);
    res.status(validation ? 400 : 500).render("error", {
      title: validation ? "Check your entries" : "Something went wrong",
      message: validation
        ? "One or more fields are missing or invalid."
        : "The request could not be completed.",
    });
  });
  return app;
}

module.exports = { createApp };
