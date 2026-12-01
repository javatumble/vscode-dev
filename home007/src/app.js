const express = require("express");
const path = require("path");
const helmet = require("helmet");
const session = require("express-session");
const { rateLimit } = require("express-rate-limit");
const { openDatabase } = require("./db");
const { migrate } = require("./db/migrate");
const { seed } = require("./db/seed");
const { SQLiteSessionStore } = require("./db/session-store");
const { csrfProtection } = require("./middleware/csrf");
const { authRouter } = require("./routes/auth");
const { gardenRouter } = require("./routes/gardens");

function createApp(options = {}) {
  const database = options.database || openDatabase();
  const sessionSecret = options.sessionSecret || process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production" && !sessionSecret)
    throw new Error("SESSION_SECRET is required in production");
  migrate(database);
  seed(database);
  const app = express();
  app.disable("x-powered-by");
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { "script-src": ["'self'"] } },
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(express.static(path.join(__dirname, "public")));
  app.use(
    session({
      name: "garden.sid",
      secret: sessionSecret || "development-only-change-me",
      store: new SQLiteSessionStore(database),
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

  app.get("/health", (request, response) => {
    try {
      database.prepare("SELECT 1").get();
      response.json({ status: "ok" });
    } catch {
      response.status(503).json({ status: "unavailable" });
    }
  });

  app.use(csrfProtection);
  app.use((request, response, next) => {
    response.locals.csrfToken = request.csrfToken();
    response.locals.currentUser = request.session.userId
      ? database
          .prepare("SELECT id, display_name FROM users WHERE id = ?")
          .get(request.session.userId)
      : null;
    next();
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use(authRouter(database, authLimiter));
  app.get("/", (request, response) =>
    response.redirect(request.session.userId ? "/gardens" : "/login"),
  );
  app.use("/gardens", gardenRouter(database));

  app.use((error, request, response, next) => {
    response.locals.currentUser ??= null;
    response.locals.csrfToken ??= "";
    if (error.code === "EBADCSRFTOKEN")
      return response
        .status(403)
        .render("error", {
          title: "Request expired",
          message: "Refresh the page and try again.",
        });
    console.error(error);
    response
      .status(500)
      .render("error", {
        title: "Something went wrong",
        message: "The request could not be completed.",
      });
  });

  return app;
}

module.exports = { createApp };
