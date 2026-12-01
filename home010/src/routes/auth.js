const express = require("express");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");
const { hashPassword, verifyPassword } = require("../security/passwords");
const { audit } = require("../services/audit-service");

const loginLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

function createAuthRouter(db) {
  const router = express.Router();
  router.get("/login", (req, res) =>
    res.render("login", { title: "Sign in", error: null }),
  );
  router.get("/register", (req, res) =>
    res.render("register", { title: "Create household", error: null }),
  );

  router.post("/register", loginLimit, async (req, res, next) => {
    try {
      const input = z
        .object({
          household: z.string().trim().min(1).max(120),
          name: z.string().trim().min(1).max(120),
          email: z.string().trim().toLowerCase().email().max(254),
          password: z.string().min(12).max(200),
        })
        .parse(req.body);
      const passwordHash = await hashPassword(input.password);
      const create = db.transaction(() => {
        const household = db
          .prepare("INSERT INTO households (name) VALUES (?)")
          .run(input.household);
        const user = db
          .prepare(
            `INSERT INTO users (household_id, email, display_name, password_hash, role)
          VALUES (?, ?, ?, ?, 'owner')`,
          )
          .run(
            household.lastInsertRowid,
            input.email,
            input.name,
            passwordHash,
          );
        return {
          id: Number(user.lastInsertRowid),
          householdId: Number(household.lastInsertRowid),
          name: input.name,
          role: "owner",
        };
      });
      const user = create();
      audit(
        db,
        { userId: user.id, householdId: user.householdId },
        "register",
        "user",
        user.id,
      );
      req.session.regenerate((error) => {
        if (error) return next(error);
        req.session.user = user;
        res.redirect("/");
      });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE")
        return res
          .status(400)
          .render("register", {
            title: "Create household",
            error: "That email is already registered.",
          });
      if (error.name === "ZodError")
        return res
          .status(400)
          .render("register", {
            title: "Create household",
            error:
              "Check every field. Passwords must be at least 12 characters.",
          });
      next(error);
    }
  });

  router.post("/login", loginLimit, async (req, res, next) => {
    try {
      const email = String(req.body.email || "")
        .trim()
        .toLowerCase();
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      if (
        !user ||
        !(await verifyPassword(
          String(req.body.password || ""),
          user.password_hash,
        ))
      ) {
        return res
          .status(401)
          .render("login", {
            title: "Sign in",
            error: "Email or password is incorrect.",
          });
      }
      req.session.regenerate((error) => {
        if (error) return next(error);
        req.session.user = {
          id: user.id,
          householdId: user.household_id,
          name: user.display_name,
          role: user.role,
        };
        audit(
          db,
          { userId: user.id, householdId: user.household_id },
          "login",
          "user",
          user.id,
        );
        res.redirect("/");
      });
    } catch (error) {
      next(error);
    }
  });

  router.post("/logout", (req, res, next) =>
    req.session.destroy((error) =>
      error ? next(error) : res.redirect("/login"),
    ),
  );
  return router;
}

module.exports = { createAuthRouter };
