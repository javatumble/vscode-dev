const express = require("express");
const { z } = require("zod");
const { verifyPassword } = require("../services/passwords");

const router = express.Router();
const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(200),
});

router.get("/login", (req, res) => {
  if (req.session.userId) return res.redirect("/");
  res.render("login", { title: "Sign in", error: null, email: "" });
});

router.post("/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success)
      return res
        .status(400)
        .render("login", {
          title: "Sign in",
          error: "Enter a valid email and password.",
          email: req.body.email || "",
        });
    const user = req.app.locals.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(parsed.data.email);
    if (
      !user ||
      !(await verifyPassword(parsed.data.password, user.password_hash))
    ) {
      return res
        .status(401)
        .render("login", {
          title: "Sign in",
          error: "Email or password is incorrect.",
          email: parsed.data.email,
        });
    }
    req.session.regenerate((error) => {
      if (error) return next(error);
      req.session.userId = user.id;
      req.session.userName = user.name;
      res.redirect("/");
    });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", (req, res, next) => {
  req.session.destroy((error) =>
    error ? next(error) : res.redirect("/login"),
  );
});

module.exports = router;
