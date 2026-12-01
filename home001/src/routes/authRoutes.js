const express = require("express");
const rateLimit = require("express-rate-limit");
const { validate } = require("../middleware/validate");
const { loginSchema, registerSchema } = require("../validation/schemas");

function createAuthRoutes(controller) {
  const router = express.Router();
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  });
  router.get("/login", controller.showLogin);
  router.post("/login", authLimiter, validate(loginSchema), controller.login);
  router.get("/register", controller.showRegister);
  router.post(
    "/register",
    authLimiter,
    validate(registerSchema),
    controller.register,
  );
  router.post("/logout", controller.logout);
  return router;
}

module.exports = { createAuthRoutes };
