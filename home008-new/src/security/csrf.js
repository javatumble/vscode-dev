const { createHmac, timingSafeEqual } = require("node:crypto");

function csrfToken(session) {
  return createHmac("sha256", session.csrf_secret)
    .update(session.id_hash)
    .digest("hex");
}

function safeEqual(left, right) {
  const a = Buffer.from(left || "", "utf8");
  const b = Buffer.from(right || "", "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function csrfProtection(req, res, next) {
  res.locals.csrfToken = csrfToken(req.session);
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const supplied = req.body?._csrf || req.get("x-csrf-token");
  if (!safeEqual(supplied, res.locals.csrfToken)) {
    const error = new Error("Your form expired. Refresh and try again.");
    error.status = 403;
    return next(error);
  }
  next();
}

module.exports = { csrfProtection, csrfToken };
