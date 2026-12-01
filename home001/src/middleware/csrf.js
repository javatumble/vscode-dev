const crypto = require("node:crypto");

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken)
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  res.locals.csrfToken = req.session.csrfToken;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();

  const submitted = req.body?._csrf || req.get("x-csrf-token");
  const expected = req.session.csrfToken;
  const valid =
    typeof submitted === "string" &&
    submitted.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(submitted), Buffer.from(expected));
  if (!valid) {
    const error = new Error("Invalid CSRF token");
    error.status = 403;
    return next(error);
  }
  next();
}

module.exports = { csrfProtection };
