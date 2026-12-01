const { randomBytes, timingSafeEqual } = require("node:crypto");
const { assertProjectRole } = require("../services/projects");

function requireAuth(req, res, next) {
  if (!req.session.userId) return res.redirect("/login");
  next();
}

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken)
    req.session.csrfToken = randomBytes(32).toString("hex");
  res.locals.csrfToken = req.session.csrfToken;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const supplied = String(req.body?._csrf || req.get("x-csrf-token") || "");
  const expected = String(req.session.csrfToken);
  const valid =
    supplied.length === expected.length &&
    timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (!valid)
    return res
      .status(403)
      .render("error", {
        title: "Request blocked",
        message:
          "The security token is missing or expired. Refresh the page and try again.",
      });
  next();
}

function requireProjectRole(requiredRole = "viewer") {
  return (req, res, next) => {
    try {
      req.project = assertProjectRole(
        req.app.locals.db,
        req.session.userId,
        Number(req.params.projectId),
        requiredRole,
      );
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { csrfProtection, requireAuth, requireProjectRole };
