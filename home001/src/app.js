const path = require("node:path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const config = require("./config");
const { openDatabase, migrate } = require("./db/database");
const { createUserRepository } = require("./repositories/userRepository");
const { createHomeRepository } = require("./repositories/homeRepository");
const {
  createMaintenanceRepository,
} = require("./repositories/maintenanceRepository");
const passwordService = require("./services/passwordService");
const { SQLiteSessionStore } = require("./services/sessionStore");
const { csrfProtection } = require("./middleware/csrf");
const { loadUser } = require("./middleware/auth");
const { createAuthController } = require("./controllers/authController");
const { createHomeController } = require("./controllers/homeController");
const {
  createMaintenanceController,
} = require("./controllers/maintenanceController");
const { createMaintenanceService } = require("./services/maintenanceService");
const { createAuthRoutes } = require("./routes/authRoutes");
const { createHomeRoutes } = require("./routes/homeRoutes");
const { createMaintenanceRoutes } = require("./routes/maintenanceRoutes");

function createApp(options = {}) {
  const database =
    options.database ||
    openDatabase(options.databasePath || config.DATABASE_PATH);
  migrate(database);
  const repositories = {
    user: createUserRepository(database),
    home: createHomeRepository(database),
    maintenance: createMaintenanceRepository(database),
  };
  const app = express();
  if (config.trustProxy) app.set("trust proxy", 1);
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { "script-src": ["'self'"], "style-src": ["'self'"] },
      },
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      limit: 120,
      standardHeaders: "draft-7",
      legacyHeaders: false,
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(
    express.static(path.join(__dirname, "public"), {
      maxAge: config.NODE_ENV === "production" ? "1d" : 0,
    }),
  );
  app.use(
    session({
      name: "maintenance.sid",
      secret: config.SESSION_SECRET,
      store: new SQLiteSessionStore(database),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: config.secureCookies,
        sameSite: "lax",
        maxAge: 7 * 24 * 60 * 60 * 1000,
      },
    }),
  );
  app.get("/health", (req, res) => {
    database.prepare("SELECT 1").get();
    res.json({ status: "ok" });
  });
  app.use(csrfProtection);
  app.use(loadUser(repositories.user));
  app.use((req, res, next) => {
    res.locals.path = req.path;
    res.locals.formatMoney = (cents) =>
      cents == null
        ? "—"
        : new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: "USD",
          }).format(cents / 100);
    next();
  });

  const authController = createAuthController({
    userRepository: repositories.user,
    passwordService,
  });
  const homeController = createHomeController({
    homeRepository: repositories.home,
    maintenanceRepository: repositories.maintenance,
  });
  const maintenanceService = createMaintenanceService(repositories.maintenance);
  const maintenanceController = createMaintenanceController({
    repository: repositories.maintenance,
    service: maintenanceService,
  });
  app.use(createAuthRoutes(authController));
  app.get("/", (req, res) => res.redirect(req.user ? "/dashboard" : "/login"));
  app.use("/homes", createHomeRoutes(homeController, repositories.home));
  app.use(createMaintenanceRoutes(maintenanceController, repositories.home));

  app.use((req, res) =>
    res
      .status(404)
      .render("error", {
        title: "Not found",
        message: "The requested page was not found.",
      }),
  );
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status || 500;
    if (status >= 500) console.error(error);
    res
      .status(status)
      .render("error", {
        title: status === 500 ? "Something went wrong" : "Request error",
        message:
          status === 500
            ? "The request could not be completed."
            : error.message,
      });
  });

  app.locals.database = database;
  app.locals.repositories = repositories;
  return app;
}

module.exports = { createApp };
