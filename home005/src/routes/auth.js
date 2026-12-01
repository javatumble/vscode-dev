const express = require("express");
const { audit } = require("../db");
const {
  clearSession,
  createSession,
  setSessionCookie,
} = require("../middleware/auth");
const { hashPassword, verifyPassword } = require("../services/password");
const { required } = require("../services/validation");

function authRoutes({ db, config }) {
  const router = express.Router();

  router.get("/register", (req, res) =>
    res.render("auth/register", { title: "Create your vault", error: null }),
  );
  router.post("/register", async (req, res) => {
    try {
      const email = required(req.body.email, "Email", 254).toLowerCase();
      const displayName = required(req.body.display_name, "Name", 100);
      const householdName = required(
        req.body.household_name,
        "Household name",
        100,
      );
      const passwordHash = await hashPassword(req.body.password);
      const create = db.transaction(() => {
        const user = db
          .prepare(
            "INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
          )
          .run(email, passwordHash, displayName);
        const household = db
          .prepare("INSERT INTO households (name) VALUES (?)")
          .run(householdName);
        db.prepare(
          "INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, 'owner')",
        ).run(household.lastInsertRowid, user.lastInsertRowid);
        for (const name of [
          "Electronics",
          "Furniture",
          "Jewelry",
          "Appliances",
          "Other",
        ]) {
          db.prepare(
            "INSERT INTO categories (household_id, name) VALUES (?, ?)",
          ).run(household.lastInsertRowid, name);
        }
        audit(db, {
          householdId: household.lastInsertRowid,
          userId: user.lastInsertRowid,
          action: "account.registered",
          ip: req.ip,
        });
        return {
          userId: user.lastInsertRowid,
          householdId: household.lastInsertRowid,
        };
      });
      const created = create();
      const session = createSession(
        db,
        created.userId,
        created.householdId,
        config.sessionTtlMs,
      );
      setSessionCookie(res, session.token, config);
      res.redirect("/");
    } catch (error) {
      const message =
        error.code === "SQLITE_CONSTRAINT_UNIQUE"
          ? "That email is already registered."
          : error.message;
      res
        .status(400)
        .render("auth/register", {
          title: "Create your vault",
          error: message,
        });
    }
  });

  router.get("/login", (req, res) =>
    res.render("auth/login", { title: "Sign in", error: null }),
  );
  router.post("/login", async (req, res) => {
    const email = String(req.body.email || "")
      .trim()
      .toLowerCase();
    const user = db
      .prepare(
        `SELECT u.*, hm.household_id FROM users u
      JOIN household_members hm ON hm.user_id = u.id WHERE u.email = ? ORDER BY hm.household_id LIMIT 1`,
      )
      .get(email);
    if (
      !user ||
      !(await verifyPassword(req.body.password || "", user.password_hash))
    ) {
      audit(db, { action: "auth.failed", details: { email }, ip: req.ip });
      return res
        .status(401)
        .render("auth/login", {
          title: "Sign in",
          error: "Email or password is incorrect.",
        });
    }
    db.prepare(
      "DELETE FROM sessions WHERE expires_at <= CURRENT_TIMESTAMP",
    ).run();
    const session = createSession(
      db,
      user.id,
      user.household_id,
      config.sessionTtlMs,
    );
    setSessionCookie(res, session.token, config);
    audit(db, {
      householdId: user.household_id,
      userId: user.id,
      action: "auth.login",
      ip: req.ip,
    });
    res.redirect("/");
  });

  router.post("/logout", (req, res) => {
    if (req.user)
      audit(db, {
        householdId: req.user.householdId,
        userId: req.user.id,
        action: "auth.logout",
        ip: req.ip,
      });
    clearSession(db, req, res, config);
    res.redirect("/login");
  });

  return router;
}

module.exports = { authRoutes };
