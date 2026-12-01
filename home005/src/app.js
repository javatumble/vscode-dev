const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const defaultConfig = require("./config");
const { openDatabase, migrate } = require("./db");
const { sessionMiddleware } = require("./middleware/auth");
const { csrfProtection } = require("./middleware/csrf");
const { authRoutes } = require("./routes/auth");
const { inventoryRoutes } = require("./routes/inventory");
const { attachmentRoutes } = require("./routes/attachments");
const { reportRoutes } = require("./routes/reports");
const { settingsRoutes } = require("./routes/settings");
const { createStorage } = require("./storage");

function createApp(options = {}) {
  const config = { ...defaultConfig, ...options.config };
  const db = options.db || openDatabase(config.databasePath);
  migrate(db);
  const storage = options.storage || createStorage(config);
  const app = express();

  if (config.trustProxy) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.locals.currency = (cents) =>
    cents == null
      ? "Not recorded"
      : new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
        }).format(cents / 100);
  app.locals.date = (value) =>
    value
      ? new Intl.DateTimeFormat("en-US", {
          dateStyle: "medium",
          timeZone: "UTC",
        }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`))
      : "Not recorded";

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "script-src": ["'self'"],
          "img-src": ["'self'", "data:"],
          "style-src": ["'self'"],
        },
      },
      crossOriginResourcePolicy: { policy: "same-origin" },
    }),
  );
  app.use(
    "/assets",
    express.static(path.join(__dirname, "../public"), {
      maxAge: config.isProduction ? "1d" : 0,
      fallthrough: false,
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 500,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  app.use(sessionMiddleware(db));
  app.use(csrfProtection(config));

  app.get("/health", (req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  });
  app.use(["/login", "/register"], authLimiter);
  app.use(authRoutes({ db, config }));
  app.use(attachmentRoutes({ db, storage, config }));
  app.use(reportRoutes({ db }));
  app.use(settingsRoutes({ db }));
  app.use(inventoryRoutes({ db }));

  app.use((req, res) =>
    res
      .status(404)
      .render("error", {
        title: "Not found",
        message: "The page or record could not be found.",
      }),
  );
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const isUploadError =
      error.name === "MulterError" ||
      /evidence|file|PDF|PNG|JPEG|type/i.test(error.message);
    const status = isUploadError ? 400 : 500;
    if (status === 500) console.error(error);
    res
      .status(status)
      .render("error", {
        title: status === 400 ? "Upload rejected" : "Something went wrong",
        message:
          status === 400
            ? error.message
            : "The request could not be completed.",
      });
  });

  app.locals.db = db;
  return app;
}

module.exports = { createApp };
