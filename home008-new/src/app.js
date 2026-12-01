const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { createSessionMiddleware } = require("./security/sessions");
const { csrfProtection } = require("./security/csrf");
const { verifyPassword } = require("./security/passwords");
const {
  requireAuth,
  requireRole,
  requireHousehold,
} = require("./middleware/authorization");
const { createDoseService } = require("./services/doses");

const DISCLAIMER =
  "This application is a record-keeping tool and does not provide medical advice.";

function createApp({
  db,
  sessionSecret,
  clock = () => new Date(),
  secureCookies = false,
}) {
  if (!db || !sessionSecret)
    throw new Error("db and sessionSecret are required");
  const app = express();
  app.disable("x-powered-by");
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { "script-src": ["'self'"] } },
    }),
  );
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  app.use(express.static(path.join(__dirname, "public")));
  app.use(
    createSessionMiddleware(db, sessionSecret, {
      clock,
      secure: secureCookies,
    }),
  );

  app.use((req, res, next) => {
    res.locals.disclaimer = DISCLAIMER;
    res.locals.currentUser = req.session.user_id
      ? {
          id: req.session.user_id,
          name: req.session.display_name,
          role: req.session.role,
        }
      : null;
    res.locals.householdId = req.session.household_id;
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

  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.get("/login", (req, res) =>
    res.render("login", { title: "Sign in", error: null }),
  );
  app.post("/login", loginLimiter, async (req, res, next) => {
    try {
      const email = String(req.body.email || "").trim();
      const password = String(req.body.password || "");
      if (!email || !password)
        return res
          .status(422)
          .render("login", {
            title: "Sign in",
            error: "Email and password are required.",
          });
      const user = db
        .prepare(
          `SELECT users.*, household_memberships.household_id, household_memberships.role
        FROM users JOIN household_memberships ON household_memberships.user_id = users.id
        WHERE users.email = ? ORDER BY household_memberships.household_id LIMIT 1`,
        )
        .get(email);
      if (!user || !(await verifyPassword(password, user.password_hash))) {
        return res
          .status(401)
          .render("login", {
            title: "Sign in",
            error: "Invalid email or password.",
          });
      }
      db.prepare(
        "UPDATE sessions SET user_id = ?, household_id = ? WHERE id_hash = ?",
      ).run(user.id, user.household_id, req.sessionHash);
      db.prepare(
        `INSERT INTO audit_events
        (household_id,user_id,action,resource_type,resource_id,occurred_at) VALUES (?,?,?,?,?,?)`,
      ).run(
        user.household_id,
        user.id,
        "login",
        "session",
        req.sessionHash,
        clock().toISOString(),
      );
      res.redirect(303, "/");
    } catch (error) {
      next(error);
    }
  });
  app.post("/logout", requireAuth, (req, res) => {
    db.prepare("DELETE FROM sessions WHERE id_hash = ?").run(req.sessionHash);
    res.set(
      "Set-Cookie",
      "pawlog_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
    );
    res.redirect(303, "/login");
  });

  app.use(requireAuth);
  app.get("/", (req, res) => {
    const doses = db
      .prepare(
        `SELECT scheduled_doses.*, medications.name medication_name, pets.name pet_name,
      dose_administration_events.event_type FROM scheduled_doses
      JOIN prescriptions ON prescriptions.id = scheduled_doses.prescription_id
      JOIN medications ON medications.id = prescriptions.medication_id
      JOIN pets ON pets.id = prescriptions.pet_id
      LEFT JOIN dose_administration_events ON dose_administration_events.scheduled_dose_id = scheduled_doses.id
      WHERE scheduled_doses.household_id = ? ORDER BY scheduled_for`,
      )
      .all(req.session.household_id);
    res.render("dashboard", { title: "Today's care", doses });
  });

  app.get(
    "/households/:householdId/pets/:id",
    requireHousehold,
    (req, res, next) => {
      const pet = db
        .prepare("SELECT * FROM pets WHERE id = ? AND household_id = ?")
        .get(req.params.id, req.session.household_id);
      if (!pet) {
        const error = new Error("Record not found");
        error.status = 404;
        return next(error);
      }
      res.json(pet);
    },
  );

  app.post(
    "/households/:householdId/doses/:id/events",
    requireHousehold,
    requireRole("owner", "caregiver"),
    (req, res, next) => {
      const eventType = req.body.eventType;
      const requestId = String(req.body.requestId || "");
      if (
        !["completed", "skipped"].includes(eventType) ||
        !requestId ||
        requestId.length > 100
      ) {
        const error = new Error("eventType and requestId are invalid");
        error.status = 422;
        return next(error);
      }
      const dose = db
        .prepare(
          `SELECT scheduled_doses.*, prescriptions.id prescription_id FROM scheduled_doses
      JOIN prescriptions ON prescriptions.id = scheduled_doses.prescription_id
      WHERE scheduled_doses.id = ? AND scheduled_doses.household_id = ?`,
        )
        .get(req.params.id, req.session.household_id);
      if (!dose) {
        const error = new Error("Record not found");
        error.status = 404;
        return next(error);
      }
      const result = createDoseService(db, clock).record({
        householdId: req.session.household_id,
        prescriptionId: dose.prescription_id,
        scheduledDoseId: dose.id,
        eventType,
        userId: req.session.user_id,
        requestId,
        notes: req.body.notes,
      });
      res.status(result.duplicate ? 200 : 201).json(result);
    },
  );

  const sections = {
    medications: [
      "Medication history",
      `SELECT dose_administration_events.occurred_at date, pets.name pet,
      medications.name item, dose_administration_events.event_type detail FROM dose_administration_events
      JOIN prescriptions ON prescriptions.id=dose_administration_events.prescription_id
      JOIN pets ON pets.id=prescriptions.pet_id JOIN medications ON medications.id=prescriptions.medication_id
      WHERE dose_administration_events.household_id=? ORDER BY occurred_at DESC`,
    ],
    pets: [
      "Pets and caregivers",
      `SELECT name item, species detail, birth_date date FROM pets WHERE household_id=? UNION ALL
      SELECT name item, relationship detail, NULL date FROM caregivers WHERE household_id=?`,
    ],
    feeding: [
      "Feeding",
      "SELECT fed_at date, food item, amount detail FROM feeding_records WHERE household_id=? ORDER BY fed_at DESC",
    ],
    symptoms: [
      "Symptoms",
      "SELECT observed_at date, description item, severity detail FROM symptoms WHERE household_id=? ORDER BY observed_at DESC",
    ],
    weight: [
      "Weight trends",
      "SELECT measured_at date, printf('%.2f %s',weight,unit) item, '' detail FROM weight_records WHERE household_id=? ORDER BY measured_at",
    ],
    vaccinations: [
      "Vaccinations",
      "SELECT administered_on date, name item, due_on detail FROM vaccinations WHERE household_id=? ORDER BY administered_on DESC",
    ],
    appointments: [
      "Veterinary appointments",
      "SELECT starts_at date, clinic item, reason detail FROM veterinary_appointments WHERE household_id=? ORDER BY starts_at",
    ],
    notes: [
      "Notes",
      "SELECT created_at date, body item, '' detail FROM notes WHERE household_id=? ORDER BY created_at DESC",
    ],
  };
  Object.entries(sections).forEach(([slug, [title, sql]]) =>
    app.get(`/${slug}`, (req, res) => {
      const statement = db.prepare(sql);
      const records =
        slug === "pets"
          ? statement.all(req.session.household_id, req.session.household_id)
          : statement.all(req.session.household_id);
      res.render("records", { title, section: slug, records });
    }),
  );

  app.get("/export.csv", (req, res) => {
    const rows = db
      .prepare(
        `SELECT pets.name pet, feeding_records.fed_at recorded_at, 'feeding' type,
      feeding_records.food detail FROM feeding_records JOIN pets ON pets.id=feeding_records.pet_id
      WHERE feeding_records.household_id=? ORDER BY recorded_at`,
      )
      .all(req.session.household_id);
    const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csv =
      [
        "pet,recorded_at,type,detail",
        ...rows.map((row) =>
          [row.pet, row.recorded_at, row.type, row.detail]
            .map(escape)
            .join(","),
        ),
      ].join("\r\n") + "\r\n";
    res.type("text/csv").attachment("pawlog-records.csv").send(csv);
  });
  app.get("/vet-summary", (req, res) => {
    const pets = db
      .prepare("SELECT * FROM pets WHERE household_id=?")
      .all(req.session.household_id);
    const prescriptions = db
      .prepare(
        `SELECT prescriptions.*, pets.name pet_name, medications.name medication_name
      FROM prescriptions JOIN pets ON pets.id=prescriptions.pet_id JOIN medications ON medications.id=prescriptions.medication_id
      WHERE prescriptions.household_id=? AND prescriptions.replaced_by_id IS NULL`,
      )
      .all(req.session.household_id);
    res.render("vet-summary", {
      title: "Veterinarian summary",
      pets,
      prescriptions,
    });
  });

  app.use((req, res, next) => {
    const error = new Error("Page not found");
    error.status = 404;
    next(error);
  });
  app.use((error, req, res, _next) => {
    const status = error.status || 500;
    res.status(status);
    if (req.accepts("html"))
      return res.render("error", {
        title: `${status} error`,
        status,
        message: status === 500 ? "Something went wrong." : error.message,
      });
    res.json({
      error: status === 500 ? "Internal server error" : error.message,
    });
  });
  return app;
}

module.exports = { createApp, DISCLAIMER };
