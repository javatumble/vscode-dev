const express = require("express");
const { hashPassword, verifyPassword } = require("../services/passwords");

function authRouter(database, limiter) {
  const router = express.Router();

  router.get("/login", (request, response) =>
    response.render("login", { title: "Sign in", error: null }),
  );
  router.get("/register", (request, response) =>
    response.render("register", { title: "Create account", error: null }),
  );

  router.post("/register", limiter, async (request, response, next) => {
    const {
      displayName,
      email,
      password,
      householdName,
      gardenName,
      zone,
      hemisphere,
      lastFrost,
      firstFrost,
    } = request.body;
    if (
      !displayName ||
      !/^\S+@\S+\.\S+$/.test(email || "") ||
      (password || "").length < 10 ||
      !householdName ||
      !gardenName
    ) {
      return response
        .status(422)
        .render("register", {
          title: "Create account",
          error:
            "Complete all required fields; passwords need at least 10 characters.",
        });
    }
    try {
      const passwordHash = await hashPassword(password);
      const create = database.transaction(() => {
        const user = database
          .prepare(
            "INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)",
          )
          .run(email.trim(), passwordHash, displayName.trim());
        const household = database
          .prepare("INSERT INTO households (name) VALUES (?)")
          .run(householdName.trim());
        database
          .prepare(
            "INSERT INTO household_members (household_id, user_id, role) VALUES (?, ?, 'owner')",
          )
          .run(household.lastInsertRowid, user.lastInsertRowid);
        database
          .prepare(
            `INSERT INTO gardens (household_id, name, growing_zone, hemisphere, last_frost_date, first_frost_date)
          VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            household.lastInsertRowid,
            gardenName.trim(),
            zone || null,
            hemisphere === "south" ? "south" : "north",
            lastFrost || null,
            firstFrost || null,
          );
        return Number(user.lastInsertRowid);
      });
      request.session.userId = create();
      response.redirect("/gardens");
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return response
          .status(422)
          .render("register", {
            title: "Create account",
            error: "That email is already registered.",
          });
      }
      next(error);
    }
  });

  router.post("/login", limiter, async (request, response, next) => {
    try {
      const user = database
        .prepare("SELECT * FROM users WHERE email = ?")
        .get((request.body.email || "").trim());
      if (
        !user ||
        !(await verifyPassword(request.body.password || "", user.password_hash))
      ) {
        return response
          .status(401)
          .render("login", {
            title: "Sign in",
            error: "Email or password is incorrect.",
          });
      }
      request.session.userId = user.id;
      response.redirect("/gardens");
    } catch (error) {
      next(error);
    }
  });

  router.post("/logout", (request, response, next) => {
    request.session.destroy((error) =>
      error ? next(error) : response.redirect("/login"),
    );
  });

  return router;
}

module.exports = { authRouter };
