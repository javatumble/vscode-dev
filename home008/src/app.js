const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const { DateTime } = require("luxon");
const { z } = require("zod");
const { migrate } = require("./db");
const { SQLiteSessionStore } = require("./middleware/session-store");
const {
  csrfProtection,
  requireUser,
  requireRole,
} = require("./middleware/security");
const { materializeSchedules } = require("./services/schedule");
const { recordDoseEvent } = require("./services/doses");

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, "hex"));
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const error = new Error(result.error.issues[0].message);
    error.status = 400;
    throw error;
  }
  return result.data;
}

function createApp({
  db,
  sessionSecret = process.env.SESSION_SECRET ||
    "development-only-secret-change-me",
}) {
  migrate(db);
  const app = express();
  app.disable("x-powered-by");
  if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { "script-src": ["'self'"] } },
    }),
  );
  app.use(express.static(path.join(__dirname, "public")));
  app.use(express.urlencoded({ extended: false, limit: "32kb" }));
  app.use(express.json({ limit: "32kb" }));
  app.use(
    session({
      name: "pawlog.sid",
      secret: sessionSecret,
      store: new SQLiteSessionStore(db),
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
  app.use((req, res, next) => {
    res.locals.user = req.session.user || null;
    res.locals.notice = req.session.notice;
    delete req.session.notice;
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

  app.get("/login", (req, res) =>
    res.render("login", { title: "Sign in", error: null }),
  );
  app.post(
    "/login",
    rateLimit({
      windowMs: 15 * 60000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
    }),
    (req, res) => {
      const input = validate(
        z.object({
          email: z.string().email(),
          password: z.string().min(1),
          _csrf: z.string(),
        }),
        req.body,
      );
      const caregiver = db
        .prepare("SELECT * FROM caregivers WHERE email = ? AND active = 1")
        .get(input.email);
      if (
        !caregiver ||
        !verifyPassword(input.password, caregiver.password_hash)
      ) {
        return res
          .status(401)
          .render("login", {
            title: "Sign in",
            error: "Email or password is incorrect.",
          });
      }
      req.session.regenerate((error) => {
        if (error) return res.status(500).end();
        req.session.user = {
          id: caregiver.id,
          householdId: caregiver.household_id,
          name: caregiver.name,
          role: caregiver.role,
        };
        req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
        res.redirect("/");
      });
    },
  );
  app.post("/logout", requireUser, (req, res) =>
    req.session.destroy(() => res.redirect("/login")),
  );

  app.use(requireUser);

  app.get("/", (req, res) => {
    const household = db
      .prepare("SELECT * FROM households WHERE id = ?")
      .get(req.session.user.householdId);
    const today = DateTime.now().setZone(household.timezone).toISODate();
    const schedules = db
      .prepare(
        `
      SELECT ms.* FROM medication_schedules ms
      JOIN medications m ON m.id = ms.medication_id
      JOIN pets p ON p.id = m.pet_id
      WHERE p.household_id = ? AND ms.active = 1 AND ms.effective_from <= ? AND (ms.effective_to IS NULL OR ms.effective_to >= ?)
    `,
      )
      .all(household.id, today, today)
      .map((row) => ({
        id: row.id,
        effectiveFrom: row.effective_from,
        effectiveTo: row.effective_to,
        times: JSON.parse(row.times_json),
        timezone: row.timezone,
      }));
    materializeSchedules(db, schedules, today, today);
    const doses = db
      .prepare(
        `
      SELECT sd.*, m.id AS medication_id, m.name AS medication_name, m.dosage, m.instructions,
             p.id AS pet_id, p.name AS pet_name,
             (SELECT de.event_type FROM dose_events de WHERE de.scheduled_dose_id = sd.id ORDER BY de.occurred_at DESC LIMIT 1) AS event_type,
             (SELECT de.occurred_at FROM dose_events de WHERE de.scheduled_dose_id = sd.id ORDER BY de.occurred_at DESC LIMIT 1) AS occurred_at,
             (SELECT COUNT(*) FROM dose_events de WHERE de.scheduled_dose_id = sd.id) AS event_count
      FROM scheduled_doses sd
      JOIN medication_schedules ms ON ms.id = sd.schedule_id
      JOIN medications m ON m.id = ms.medication_id
      JOIN pets p ON p.id = m.pet_id
      WHERE p.household_id = ? AND sd.local_date = ?
      ORDER BY sd.scheduled_for
    `,
      )
      .all(household.id, today)
      .map((dose) => ({
        ...dose,
        displayTime: DateTime.fromISO(dose.scheduled_for)
          .setZone(household.timezone)
          .toFormat("h:mm a"),
        missed:
          !dose.event_type &&
          DateTime.fromISO(dose.scheduled_for) < DateTime.now(),
      }));
    const pets = db
      .prepare(
        "SELECT * FROM pets WHERE household_id = ? AND active = 1 ORDER BY name",
      )
      .all(household.id);
    const appointments = db
      .prepare(
        `
      SELECT a.*, p.name AS pet_name FROM appointments a JOIN pets p ON p.id = a.pet_id
      WHERE p.household_id = ? AND a.status = 'scheduled' AND a.starts_at >= ? ORDER BY a.starts_at LIMIT 5
    `,
      )
      .all(household.id, new Date().toISOString());
    const recent = db
      .prepare(
        `
      SELECT 'Feeding' AS type, f.occurred_at AS at, p.name AS pet_name, f.food AS detail FROM feedings f JOIN pets p ON p.id=f.pet_id WHERE p.household_id=?
      UNION ALL SELECT 'Symptom', s.occurred_at, p.name, s.symptom FROM symptoms s JOIN pets p ON p.id=s.pet_id WHERE p.household_id=?
      UNION ALL SELECT 'Weight', w.measured_at, p.name, w.weight || ' ' || w.unit FROM weights w JOIN pets p ON p.id=w.pet_id WHERE p.household_id=?
      ORDER BY at DESC LIMIT 8
    `,
      )
      .all(household.id, household.id, household.id);
    res.render("dashboard", {
      title: "Today",
      household,
      today,
      doses,
      pets,
      appointments,
      recent,
    });
  });

  app.post("/doses", requireRole("caregiver"), (req, res) => {
    const input = validate(
      z.object({
        scheduledDoseId: z.coerce.number().int().positive(),
        medicationId: z.coerce.number().int().positive(),
        eventType: z.enum(["given", "skipped"]),
        occurredAt: z.string().min(1),
        note: z.string().max(500).optional(),
        idempotencyKey: z.string().uuid(),
        _csrf: z.string(),
      }),
      req.body,
    );
    const allowed = db
      .prepare(
        `SELECT 1 FROM medications m JOIN pets p ON p.id=m.pet_id WHERE m.id=? AND p.household_id=?`,
      )
      .get(input.medicationId, req.session.user.householdId);
    if (!allowed) return res.status(404).end();
    const result = recordDoseEvent(db, {
      ...input,
      caregiverId: req.session.user.id,
      occurredAt: DateTime.fromISO(input.occurredAt).toUTC().toISO(),
    });
    req.session.notice = result.duplicate
      ? "That dose event was already recorded."
      : `Dose marked ${input.eventType}.`;
    res.redirect("/");
  });

  const logConfig = {
    feedings: {
      schema: z.object({
        petId: z.coerce.number().int(),
        occurredAt: z.string(),
        food: z.string().min(1).max(120),
        amount: z.string().max(80).optional(),
        note: z.string().max(500).optional(),
        _csrf: z.string(),
      }),
      sql: "INSERT INTO feedings (pet_id, caregiver_id, occurred_at, food, amount, note) VALUES (@petId,@caregiverId,@occurredAt,@food,@amount,@note)",
    },
    symptoms: {
      schema: z.object({
        petId: z.coerce.number().int(),
        occurredAt: z.string(),
        symptom: z.string().min(1).max(120),
        severity: z.coerce.number().int().min(1).max(5),
        note: z.string().max(500).optional(),
        _csrf: z.string(),
      }),
      sql: "INSERT INTO symptoms (pet_id, caregiver_id, occurred_at, symptom, severity, note) VALUES (@petId,@caregiverId,@occurredAt,@symptom,@severity,@note)",
    },
    weights: {
      schema: z.object({
        petId: z.coerce.number().int(),
        measuredAt: z.string(),
        weight: z.coerce.number().positive(),
        unit: z.enum(["lb", "kg"]),
        _csrf: z.string(),
      }),
      sql: "INSERT INTO weights (pet_id, caregiver_id, measured_at, weight, unit) VALUES (@petId,@caregiverId,@measuredAt,@weight,@unit)",
    },
    notes: {
      schema: z.object({
        petId: z.coerce.number().int(),
        body: z.string().min(1).max(2000),
        _csrf: z.string(),
      }),
      sql: "INSERT INTO notes (pet_id, caregiver_id, body) VALUES (@petId,@caregiverId,@body)",
    },
  };
  app.post("/logs/:kind", requireRole("caregiver"), (req, res) => {
    const config = logConfig[req.params.kind];
    if (!config) return res.status(404).end();
    const input = validate(config.schema, req.body);
    const pet = db
      .prepare("SELECT 1 FROM pets WHERE id=? AND household_id=?")
      .get(input.petId, req.session.user.householdId);
    if (!pet) return res.status(404).end();
    const normalized = {
      ...input,
      caregiverId: req.session.user.id,
      amount: input.amount || null,
      note: input.note || null,
    };
    if (normalized.occurredAt)
      normalized.occurredAt = DateTime.fromISO(normalized.occurredAt)
        .toUTC()
        .toISO();
    if (normalized.measuredAt)
      normalized.measuredAt = DateTime.fromISO(normalized.measuredAt)
        .toUTC()
        .toISO();
    db.prepare(config.sql).run(normalized);
    req.session.notice = "Care entry recorded.";
    res.redirect("/");
  });

  app.get("/pets/:id", (req, res) => {
    const pet = db
      .prepare("SELECT * FROM pets WHERE id=? AND household_id=?")
      .get(req.params.id, req.session.user.householdId);
    if (!pet)
      return res
        .status(404)
        .render("error", { title: "Not found", message: "Pet not found." });
    const medications = db
      .prepare("SELECT * FROM medications WHERE pet_id=? ORDER BY name")
      .all(pet.id);
    const history = db
      .prepare(
        `
      SELECT de.*, m.name AS medication_name, m.dosage, c.name AS caregiver_name
      FROM dose_events de JOIN medications m ON m.id=de.medication_id JOIN caregivers c ON c.id=de.caregiver_id
      WHERE m.pet_id=? ORDER BY de.occurred_at DESC LIMIT 100
    `,
      )
      .all(pet.id);
    const weights = db
      .prepare("SELECT * FROM weights WHERE pet_id=? ORDER BY measured_at")
      .all(pet.id);
    const symptoms = db
      .prepare(
        "SELECT * FROM symptoms WHERE pet_id=? ORDER BY occurred_at DESC LIMIT 30",
      )
      .all(pet.id);
    const vaccinations = db
      .prepare(
        "SELECT * FROM vaccinations WHERE pet_id=? ORDER BY administered_on DESC",
      )
      .all(pet.id);
    const appointments = db
      .prepare(
        "SELECT * FROM appointments WHERE pet_id=? ORDER BY starts_at DESC",
      )
      .all(pet.id);
    const notes = db
      .prepare(
        "SELECT n.*, c.name AS caregiver_name FROM notes n JOIN caregivers c ON c.id=n.caregiver_id WHERE pet_id=? ORDER BY n.created_at DESC",
      )
      .all(pet.id);
    res.render("pet", {
      title: pet.name,
      pet,
      medications,
      history,
      weights,
      symptoms,
      vaccinations,
      appointments,
      notes,
    });
  });

  app.get("/manage", (req, res) => {
    const householdId = req.session.user.householdId;
    const pets = db
      .prepare(
        "SELECT * FROM pets WHERE household_id=? AND active=1 ORDER BY name",
      )
      .all(householdId);
    const caregivers = db
      .prepare(
        "SELECT id,name,email,role,active FROM caregivers WHERE household_id=? ORDER BY name",
      )
      .all(householdId);
    const medications = db
      .prepare(
        `SELECT m.*,p.name AS pet_name FROM medications m JOIN pets p ON p.id=m.pet_id WHERE p.household_id=? ORDER BY p.name,m.name`,
      )
      .all(householdId);
    res.render("manage", {
      title: "Household records",
      pets,
      caregivers,
      medications,
    });
  });

  app.post("/pets", requireRole("owner"), (req, res) => {
    const input = validate(
      z.object({
        name: z.string().min(1).max(80),
        species: z.string().min(1).max(80),
        breed: z.string().max(100).optional(),
        birthDate: z.string().optional(),
        allergies: z.string().max(500).optional(),
        veterinaryContact: z.string().max(500).optional(),
        _csrf: z.string(),
      }),
      req.body,
    );
    db.prepare(
      "INSERT INTO pets (household_id,name,species,breed,birth_date,allergies,veterinary_contact) VALUES (?,?,?,?,?,?,?)",
    ).run(
      req.session.user.householdId,
      input.name,
      input.species,
      input.breed || null,
      input.birthDate || null,
      input.allergies || null,
      input.veterinaryContact || null,
    );
    req.session.notice = "Pet added.";
    res.redirect("/manage");
  });

  app.post("/caregivers", requireRole("owner"), (req, res) => {
    const input = validate(
      z.object({
        name: z.string().min(1).max(80),
        email: z.string().email(),
        password: z.string().min(10).max(200),
        role: z.enum(["owner", "caregiver", "viewer"]),
        _csrf: z.string(),
      }),
      req.body,
    );
    db.prepare(
      "INSERT INTO caregivers (household_id,name,email,password_hash,role) VALUES (?,?,?,?,?)",
    ).run(
      req.session.user.householdId,
      input.name,
      input.email,
      hashPassword(input.password),
      input.role,
    );
    req.session.notice = "Caregiver added.";
    res.redirect("/manage");
  });

  app.post("/medications", requireRole("owner"), (req, res) => {
    const input = validate(
      z.object({
        petId: z.coerce.number().int(),
        name: z.string().min(1).max(120),
        dosage: z.string().min(1).max(120),
        instructions: z.string().max(500).optional(),
        prescribedBy: z.string().max(120).optional(),
        asNeeded: z.string().optional(),
        effectiveFrom: z.string().optional(),
        times: z.string().optional(),
        _csrf: z.string(),
      }),
      req.body,
    );
    const pet = db
      .prepare("SELECT 1 FROM pets WHERE id=? AND household_id=?")
      .get(input.petId, req.session.user.householdId);
    if (!pet) return res.status(404).end();
    const household = db
      .prepare("SELECT timezone FROM households WHERE id=?")
      .get(req.session.user.householdId);
    const write = db.transaction(() => {
      const medicationId = Number(
        db
          .prepare(
            "INSERT INTO medications (pet_id,name,dosage,instructions,as_needed,prescribed_by) VALUES (?,?,?,?,?,?)",
          )
          .run(
            input.petId,
            input.name,
            input.dosage,
            input.instructions || null,
            input.asNeeded ? 1 : 0,
            input.prescribedBy || null,
          ).lastInsertRowid,
      );
      if (!input.asNeeded) {
        const times = (input.times || "")
          .split(",")
          .map((time) => time.trim())
          .filter((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time));
        if (!input.effectiveFrom || !times.length) {
          const error = new Error(
            "Scheduled medicines need a start date and valid HH:MM times.",
          );
          error.status = 400;
          throw error;
        }
        db.prepare(
          "INSERT INTO medication_schedules (medication_id,effective_from,times_json,timezone) VALUES (?,?,?,?)",
        ).run(
          medicationId,
          input.effectiveFrom,
          JSON.stringify(times),
          household.timezone,
        );
      }
    });
    write();
    req.session.notice = "Medication added.";
    res.redirect("/manage");
  });

  app.post("/schedules", requireRole("owner"), (req, res) => {
    const input = validate(
      z.object({
        medicationId: z.coerce.number().int(),
        effectiveFrom: z.string().min(10),
        times: z.string().min(1),
        _csrf: z.string(),
      }),
      req.body,
    );
    const medication = db
      .prepare(
        "SELECT m.id FROM medications m JOIN pets p ON p.id=m.pet_id WHERE m.id=? AND p.household_id=?",
      )
      .get(input.medicationId, req.session.user.householdId);
    if (!medication) return res.status(404).end();
    const times = input.times
      .split(",")
      .map((time) => time.trim())
      .filter((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time));
    if (!times.length) {
      const error = new Error("Enter at least one valid HH:MM time.");
      error.status = 400;
      throw error;
    }
    const household = db
      .prepare("SELECT timezone FROM households WHERE id=?")
      .get(req.session.user.householdId);
    db.transaction(() => {
      const result = db
        .prepare(
          "INSERT INTO medication_schedules (medication_id,effective_from,times_json,timezone) VALUES (?,?,?,?)",
        )
        .run(
          input.medicationId,
          input.effectiveFrom,
          JSON.stringify(times),
          household.timezone,
        );
      const previousEnd = DateTime.fromISO(input.effectiveFrom)
        .minus({ days: 1 })
        .toISODate();
      db.prepare(
        "UPDATE medication_schedules SET active=0,effective_to=?,replaced_by_id=? WHERE medication_id=? AND id<>? AND active=1",
      ).run(
        previousEnd,
        result.lastInsertRowid,
        input.medicationId,
        result.lastInsertRowid,
      );
    })();
    req.session.notice =
      "Prescription schedule changed; prior schedule retained in the audit record.";
    res.redirect("/manage");
  });

  app.post("/vaccinations", requireRole("caregiver"), (req, res) => {
    const input = validate(
      z.object({
        petId: z.coerce.number().int(),
        name: z.string().min(1).max(120),
        administeredOn: z.string().min(10),
        dueOn: z.string().optional(),
        provider: z.string().max(200).optional(),
        lotNumber: z.string().max(100).optional(),
        _csrf: z.string(),
      }),
      req.body,
    );
    if (
      !db
        .prepare("SELECT 1 FROM pets WHERE id=? AND household_id=?")
        .get(input.petId, req.session.user.householdId)
    )
      return res.status(404).end();
    db.prepare(
      "INSERT INTO vaccinations (pet_id,name,administered_on,due_on,provider,lot_number) VALUES (?,?,?,?,?,?)",
    ).run(
      input.petId,
      input.name,
      input.administeredOn,
      input.dueOn || null,
      input.provider || null,
      input.lotNumber || null,
    );
    req.session.notice = "Vaccination recorded.";
    res.redirect("/manage");
  });

  app.post("/appointments", requireRole("caregiver"), (req, res) => {
    const input = validate(
      z.object({
        petId: z.coerce.number().int(),
        startsAt: z.string().min(1),
        clinic: z.string().min(1).max(200),
        reason: z.string().min(1).max(200),
        note: z.string().max(500).optional(),
        _csrf: z.string(),
      }),
      req.body,
    );
    const pet = db
      .prepare("SELECT 1 FROM pets WHERE id=? AND household_id=?")
      .get(input.petId, req.session.user.householdId);
    if (!pet) return res.status(404).end();
    db.prepare(
      "INSERT INTO appointments (pet_id,starts_at,clinic,reason,note) VALUES (?,?,?,?,?)",
    ).run(
      input.petId,
      DateTime.fromISO(input.startsAt).toUTC().toISO(),
      input.clinic,
      input.reason,
      input.note || null,
    );
    req.session.notice = "Appointment added.";
    res.redirect("/manage");
  });

  app.get("/summary/:id", (req, res) => {
    const pet = db
      .prepare("SELECT * FROM pets WHERE id=? AND household_id=?")
      .get(req.params.id, req.session.user.householdId);
    if (!pet) return res.status(404).end();
    const medications = db
      .prepare("SELECT * FROM medications WHERE pet_id=?")
      .all(pet.id);
    const weights = db
      .prepare(
        "SELECT * FROM weights WHERE pet_id=? ORDER BY measured_at DESC LIMIT 12",
      )
      .all(pet.id);
    const symptoms = db
      .prepare(
        "SELECT * FROM symptoms WHERE pet_id=? ORDER BY occurred_at DESC LIMIT 20",
      )
      .all(pet.id);
    const vaccinations = db
      .prepare(
        "SELECT * FROM vaccinations WHERE pet_id=? ORDER BY administered_on DESC",
      )
      .all(pet.id);
    const history = db
      .prepare(
        "SELECT de.*,m.name AS medication_name,m.dosage,c.name AS caregiver_name FROM dose_events de JOIN medications m ON m.id=de.medication_id JOIN caregivers c ON c.id=de.caregiver_id WHERE m.pet_id=? ORDER BY de.occurred_at DESC LIMIT 50",
      )
      .all(pet.id);
    res.render("summary", {
      title: `${pet.name} veterinary summary`,
      pet,
      medications,
      weights,
      symptoms,
      vaccinations,
      history,
      generatedAt: new Date().toISOString(),
    });
  });

  app.get("/export/:id.csv", (req, res) => {
    const pet = db
      .prepare("SELECT * FROM pets WHERE id=? AND household_id=?")
      .get(req.params.id, req.session.user.householdId);
    if (!pet) return res.status(404).end();
    const rows = db
      .prepare(
        `
      SELECT de.occurred_at, m.name AS medication, m.dosage, de.event_type, c.name AS caregiver, de.note
      FROM dose_events de JOIN medications m ON m.id=de.medication_id JOIN caregivers c ON c.id=de.caregiver_id
      WHERE m.pet_id=? ORDER BY de.occurred_at DESC
    `,
      )
      .all(pet.id);
    const csv = [
      ["occurred_at", "medication", "dosage", "event", "caregiver", "note"],
      ...rows.map(Object.values),
    ]
      .map((row) => row.map(csvCell).join(","))
      .join("\r\n");
    res
      .type("text/csv")
      .attachment(
        `${pet.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-medication-history.csv`,
      )
      .send(csv);
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error(error);
    res
      .status(error.status || 500)
      .render("error", {
        title: error.status ? "Invalid request" : "Something went wrong",
        message: error.status
          ? error.message
          : "The request could not be completed.",
      });
  });
  return app;
}

module.exports = { createApp };
