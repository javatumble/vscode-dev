const path = require("path");
const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const { randomBytes, timingSafeEqual } = require("crypto");
const { rateLimit } = require("express-rate-limit");
const { createDatabase, migrate } = require("./db");
const SQLiteSessionStore = require("./security/sqlite-session-store");
const { verifyPassword } = require("./security/passwords");
const { generateRotation } = require("./services/scheduler");
const { mondayOf, weekFor } = require("./services/dates");

function json(value, fallback = []) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function positiveId(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function text(value, max = 120) {
  const result = String(value || "").trim();
  return result && result.length <= max ? result : null;
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken)
    req.session.csrfToken = randomBytes(32).toString("base64url");
  req.csrfToken = () => req.session.csrfToken;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const supplied = Buffer.from(String(req.body._csrf || ""));
  const expected = Buffer.from(req.session.csrfToken);
  if (
    supplied.length === expected.length &&
    timingSafeEqual(supplied, expected)
  )
    return next();
  const error = new Error("Invalid CSRF token");
  error.code = "EBADCSRFTOKEN";
  next(error);
}

function createApp(options = {}) {
  const app = express();
  const db = options.db || createDatabase();
  migrate(db);
  app.locals.db = db;
  app.locals.currentUser = null;
  app.locals.csrfToken = "";
  app.locals.message = null;

  if (process.env.NODE_ENV === "production" && !process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is required in production");
  }

  app.set("view engine", "ejs");
  app.set("views", path.join(__dirname, "views"));
  app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { scriptSrc: ["'self'"] } },
    }),
  );
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );
  app.use(express.urlencoded({ extended: false, limit: "32kb" }));
  app.use(express.static(path.join(__dirname, "public"), { maxAge: "1h" }));
  app.use(
    session({
      name: "chore.sid",
      secret: process.env.SESSION_SECRET || "development-only-change-me",
      store: new SQLiteSessionStore(db),
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 86400000,
      },
    }),
  );

  app.get("/health", (req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.use(csrfProtection);
  app.use((req, res, next) => {
    res.locals.csrfToken = req.csrfToken();
    res.locals.currentUser = req.session.user || null;
    res.locals.message = req.query.message
      ? String(req.query.message).slice(0, 160)
      : null;
    next();
  });

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
  const requireAuth = (req, res, next) =>
    req.session.user ? next() : res.redirect("/login");
  const requireAdult = (req, res, next) =>
    req.session.user?.role === "adult"
      ? next()
      : res
          .status(403)
          .render("error", {
            title: "Not allowed",
            message: "An adult account is required.",
          });

  function audit(req, action, entityType, entityId, details = {}) {
    db.prepare(
      "INSERT INTO audit_log (household_id, actor_user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(
      req.session.user.householdId,
      req.session.user.id,
      action,
      entityType,
      entityId,
      JSON.stringify(details),
    );
  }

  function scopedAssignment(req, assignmentId) {
    return db
      .prepare("SELECT * FROM assignments WHERE id = ? AND household_id = ?")
      .get(assignmentId, req.session.user.householdId);
  }

  app.get("/", (req, res) =>
    res.redirect(req.session.user ? "/board" : "/login"),
  );
  app.get("/login", (req, res) =>
    res.render("login", { title: "Sign in", error: null }),
  );
  app.post("/login", loginLimiter, (req, res) => {
    const email = text(req.body.email, 254)?.toLowerCase();
    const password = String(req.body.password || "");
    const user = email
      ? db
          .prepare(
            `
      SELECT u.id, u.email, u.password_hash, u.display_name, m.household_id, m.role
      FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.email = ? ORDER BY m.household_id LIMIT 1
    `,
          )
          .get(email)
      : null;
    if (!user || !verifyPassword(password, user.password_hash)) {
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
        name: user.display_name,
        role: user.role,
        householdId: user.household_id,
      };
      res.redirect("/board");
    });
  });
  app.post("/logout", requireAuth, (req, res) =>
    req.session.destroy(() => res.redirect("/login")),
  );

  app.get("/board", requireAuth, (req, res) => {
    const householdId = req.session.user.householdId;
    const weekStart = mondayOf(req.query.week);
    const week = weekFor(weekStart);
    const assignments = db
      .prepare(
        `
      SELECT a.*, c.name AS chore_name, u.display_name AS member_name
      FROM assignments a JOIN chores c ON c.id = a.chore_id JOIN users u ON u.id = a.user_id
      WHERE a.household_id = ? AND a.week_start = ? ORDER BY a.due_date, c.name
    `,
      )
      .all(householdId, weekStart);
    const members = db
      .prepare(
        `
      SELECT u.id, u.display_name, m.role,
        COALESCE(SUM(CASE WHEN a.status = 'completed' THEN a.points ELSE 0 END), 0) AS completed_points
      FROM memberships m JOIN users u ON u.id = m.user_id
      LEFT JOIN assignments a ON a.user_id = u.id AND a.household_id = m.household_id AND a.week_start = ?
      WHERE m.household_id = ? GROUP BY u.id ORDER BY u.display_name
    `,
      )
      .all(weekStart, householdId);
    const streaks = Object.fromEntries(
      members.map((member) => {
        const statuses = db
          .prepare(
            "SELECT status FROM assignments WHERE household_id = ? AND user_id = ? ORDER BY due_date DESC LIMIT 30",
          )
          .all(householdId, member.id);
        let streak = 0;
        for (const item of statuses) {
          if (item.status !== "completed") break;
          streak += 1;
        }
        return [member.id, streak];
      }),
    );
    const swaps = db
      .prepare(
        `
      SELECT s.*, c.name AS chore_name, requester.display_name AS requester_name
      FROM swap_requests s JOIN assignments a ON a.id = s.assignment_id JOIN chores c ON c.id = a.chore_id
      JOIN users requester ON requester.id = s.requested_by
      WHERE s.household_id = ? AND s.status = 'pending' AND s.requested_with = ?
    `,
      )
      .all(householdId, req.session.user.id);
    const auditRows =
      req.session.user.role === "adult"
        ? db
            .prepare(
              `
      SELECT l.*, u.display_name AS actor_name FROM audit_log l LEFT JOIN users u ON u.id = l.actor_user_id
      WHERE l.household_id = ? ORDER BY l.created_at DESC LIMIT 20
    `,
            )
            .all(householdId)
        : [];
    res.render("board", {
      title: "Weekly board",
      week,
      weekStart,
      assignments,
      members,
      streaks,
      swaps,
      auditRows,
    });
  });

  app.post("/rotation/generate", requireAuth, requireAdult, (req, res) => {
    const householdId = req.session.user.householdId;
    const weekStart = mondayOf(req.body.weekStart);
    const week = weekFor(weekStart);
    const rows = db
      .prepare(
        `
      SELECT u.id, m.age, m.available_days,
        COALESCE(SUM(CASE WHEN a.week_start = ? AND a.status != 'skipped' THEN a.points ELSE 0 END), 0) current_points
      FROM memberships m JOIN users u ON u.id = m.user_id
      LEFT JOIN assignments a ON a.user_id = u.id AND a.household_id = m.household_id
      WHERE m.household_id = ? GROUP BY u.id
    `,
      )
      .all(weekStart, householdId);
    const members = rows.map((member) => ({
      id: member.id,
      age: member.age,
      currentPoints: member.current_points,
      availableDays: week
        .filter((day) => json(member.available_days).includes(day.name))
        .map((day) => day.date),
    }));
    const choreRows = db
      .prepare("SELECT * FROM chores WHERE household_id = ? AND active = 1")
      .all(householdId);
    const eligibility = db.prepare(
      "SELECT user_id FROM chore_eligibility WHERE chore_id = ?",
    );
    const chores = choreRows.map((chore) => ({
      id: chore.id,
      points: chore.points,
      minAge: chore.min_age,
      preferredDays: week
        .filter((day) => json(chore.preferred_days).includes(day.name))
        .map((day) => day.date),
      eligibleMemberIds: eligibility.all(chore.id).map((row) => row.user_id),
    }));
    const history = db
      .prepare(
        "SELECT user_id memberId, chore_id choreId, week_start weekStart FROM assignments WHERE household_id = ? AND week_start < ? ORDER BY week_start DESC",
      )
      .all(householdId, weekStart);
    const rotation = generateRotation({
      members,
      chores,
      history,
      seed: text(req.body.seed, 80) || weekStart,
      weekDays: week.map((day) => day.date),
    });
    const insert = db.prepare(
      "INSERT OR IGNORE INTO assignments (household_id, chore_id, user_id, week_start, due_date, points) VALUES (?, ?, ?, ?, ?, ?)",
    );
    db.transaction(() => {
      for (const item of rotation)
        insert.run(
          householdId,
          item.choreId,
          item.memberId,
          weekStart,
          item.day,
          item.points,
        );
      audit(req, "rotation.generated", "week", null, {
        weekStart,
        seed: text(req.body.seed, 80) || weekStart,
        count: rotation.length,
      });
    })();
    res.redirect(`/board?week=${weekStart}&message=Rotation generated`);
  });

  app.post("/chores", requireAuth, requireAdult, (req, res) => {
    const name = text(req.body.name, 80);
    const points = positiveId(req.body.points);
    const minAge = Number.parseInt(req.body.minAge || "0", 10);
    const preferredDay = text(req.body.preferredDay, 12);
    if (
      !name ||
      !points ||
      points > 100 ||
      !Number.isInteger(minAge) ||
      minAge < 0 ||
      minAge > 120
    )
      return res
        .status(400)
        .render("error", {
          title: "Invalid chore",
          message: "Check the chore name, points, and minimum age.",
        });
    const result = db
      .prepare(
        "INSERT INTO chores (household_id, name, points, min_age, preferred_days) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        req.session.user.householdId,
        name,
        points,
        minAge,
        JSON.stringify(preferredDay ? [preferredDay] : []),
      );
    audit(req, "chore.created", "chore", result.lastInsertRowid, {
      name,
      points,
    });
    res.redirect("/board?message=Chore added");
  });

  app.post(
    "/assignments/:id/override",
    requireAuth,
    requireAdult,
    (req, res) => {
      const assignment = scopedAssignment(req, positiveId(req.params.id));
      const memberId = positiveId(req.body.memberId);
      const membership =
        memberId &&
        db
          .prepare(
            "SELECT 1 FROM memberships WHERE household_id = ? AND user_id = ?",
          )
          .get(req.session.user.householdId, memberId);
      if (!assignment || !membership)
        return res
          .status(404)
          .render("error", {
            title: "Not found",
            message: "Assignment or member was not found.",
          });
      db.prepare(
        "UPDATE assignments SET user_id = ?, overridden = 1 WHERE id = ?",
      ).run(memberId, assignment.id);
      audit(req, "assignment.overridden", "assignment", assignment.id, {
        from: assignment.user_id,
        to: memberId,
      });
      res.redirect(
        `/board?week=${assignment.week_start}&message=Assignment updated`,
      );
    },
  );

  app.post("/assignments/:id/complete", requireAuth, (req, res) => {
    const assignment = scopedAssignment(req, positiveId(req.params.id));
    if (!assignment) return res.sendStatus(404);
    if (
      req.session.user.role !== "adult" &&
      assignment.user_id !== req.session.user.id
    )
      return res.sendStatus(403);
    db.prepare(
      "UPDATE assignments SET status = 'completed', completed_at = CURRENT_TIMESTAMP, skip_reason = NULL WHERE id = ?",
    ).run(assignment.id);
    audit(req, "assignment.completed", "assignment", assignment.id);
    res.redirect(
      `/board?week=${assignment.week_start}&message=Marked complete`,
    );
  });

  app.post("/assignments/:id/skip", requireAuth, (req, res) => {
    const assignment = scopedAssignment(req, positiveId(req.params.id));
    const reason = text(req.body.reason, 200);
    if (!assignment) return res.sendStatus(404);
    if (
      req.session.user.role !== "adult" &&
      assignment.user_id !== req.session.user.id
    )
      return res.sendStatus(403);
    if (!reason)
      return res
        .status(400)
        .render("error", {
          title: "Reason required",
          message: "Add a short reason for the skip.",
        });
    db.prepare(
      "UPDATE assignments SET status = 'skipped', skip_reason = ?, completed_at = NULL WHERE id = ?",
    ).run(reason, assignment.id);
    audit(req, "assignment.skipped", "assignment", assignment.id, { reason });
    res.redirect(`/board?week=${assignment.week_start}&message=Skip recorded`);
  });

  app.post("/assignments/:id/swap", requireAuth, (req, res) => {
    const assignment = scopedAssignment(req, positiveId(req.params.id));
    const requestedWith = positiveId(req.body.memberId);
    const target =
      requestedWith &&
      db
        .prepare(
          "SELECT 1 FROM memberships WHERE household_id = ? AND user_id = ?",
        )
        .get(req.session.user.householdId, requestedWith);
    if (
      !assignment ||
      assignment.user_id !== req.session.user.id ||
      !target ||
      requestedWith === req.session.user.id
    )
      return res.sendStatus(400);
    const result = db
      .prepare(
        "INSERT INTO swap_requests (household_id, assignment_id, requested_by, requested_with) VALUES (?, ?, ?, ?)",
      )
      .run(
        req.session.user.householdId,
        assignment.id,
        req.session.user.id,
        requestedWith,
      );
    audit(req, "swap.requested", "swap", result.lastInsertRowid, {
      assignmentId: assignment.id,
      requestedWith,
    });
    res.redirect(`/board?week=${assignment.week_start}&message=Swap requested`);
  });

  app.post("/swaps/:id/respond", requireAuth, (req, res) => {
    const swap = db
      .prepare(
        `SELECT s.*, a.week_start, a.user_id FROM swap_requests s JOIN assignments a ON a.id = s.assignment_id
      WHERE s.id = ? AND s.household_id = ? AND s.requested_with = ? AND s.status = 'pending'`,
      )
      .get(
        positiveId(req.params.id),
        req.session.user.householdId,
        req.session.user.id,
      );
    const response = req.body.response;
    if (!swap || !["accepted", "declined"].includes(response))
      return res.sendStatus(400);
    db.transaction(() => {
      db.prepare("UPDATE swap_requests SET status = ? WHERE id = ?").run(
        response,
        swap.id,
      );
      if (response === "accepted") {
        const counterpart = db
          .prepare(
            "SELECT id FROM assignments WHERE household_id = ? AND user_id = ? AND week_start = ? AND status = 'assigned' AND id != ? ORDER BY points LIMIT 1",
          )
          .get(
            req.session.user.householdId,
            req.session.user.id,
            swap.week_start,
            swap.assignment_id,
          );
        db.prepare(
          "UPDATE assignments SET user_id = ?, overridden = 1 WHERE id = ?",
        ).run(req.session.user.id, swap.assignment_id);
        if (counterpart)
          db.prepare(
            "UPDATE assignments SET user_id = ?, overridden = 1 WHERE id = ?",
          ).run(swap.requested_by, counterpart.id);
      }
      audit(req, `swap.${response}`, "swap", swap.id);
    })();
    res.redirect(`/board?week=${swap.week_start}&message=Swap ${response}`);
  });

  app.use((error, req, res, next) => {
    if (error.code === "EBADCSRFTOKEN")
      return res
        .status(403)
        .render("error", {
          title: "Request expired",
          message: "Refresh the page and try again.",
        });
    next(error);
  });
  app.use((error, req, res, next) => {
    console.error(error);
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
