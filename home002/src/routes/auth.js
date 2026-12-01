const express = require("express");
const { hashPassword, verifyPassword } = require("../security/passwords");
const { PantryRepository } = require("../repositories/pantryRepository");
const { text } = require("../utils/values");

function authRouter(db) {
  const router = express.Router();
  const repository = new PantryRepository(db);
  router.get("/login", (req, res) =>
    res.render("auth/login", { title: "Sign in" }),
  );
  router.get("/register", (req, res) =>
    res.render("auth/register", { title: "Create account" }),
  );

  router.post("/register", async (req, res, next) => {
    try {
      const email = text(req.body.email, "Email", 254).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new Error("Enter a valid email address");
      const passwordHash = await hashPassword(req.body.password);
      const result = repository.createAccount({
        email,
        passwordHash,
        displayName: text(req.body.displayName, "Name", 80),
        householdName: text(req.body.householdName, "Household name", 80),
      });
      req.session.regenerate((error) => {
        if (error) return next(error);
        req.session.userId = Number(result.userId);
        req.session.householdId = Number(result.householdId);
        res.redirect("/");
      });
    } catch (error) {
      res
        .status(422)
        .render("auth/register", {
          title: "Create account",
          error:
            error.code === "SQLITE_CONSTRAINT_UNIQUE"
              ? "That email is already registered"
              : error.message,
        });
    }
  });

  router.post("/login", async (req, res, next) => {
    const user = repository.userByEmail(String(req.body.email || "").trim());
    if (!user || !(await verifyPassword(req.body.password, user.password_hash)))
      return res
        .status(401)
        .render("auth/login", {
          title: "Sign in",
          error: "Email or password is incorrect",
        });
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.userId = user.id;
      req.session.householdId = user.household_id;
      res.redirect("/");
    });
  });

  router.post("/logout", (req, res, next) =>
    req.session.destroy((error) =>
      error ? next(error) : res.redirect("/login"),
    ),
  );
  return router;
}

module.exports = { authRouter };
