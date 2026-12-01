const crypto = require("crypto");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function csrfProtection(request, response, next) {
  if (!request.session.csrfToken)
    request.session.csrfToken = crypto.randomBytes(32).toString("hex");
  request.csrfToken = () => request.session.csrfToken;
  if (SAFE_METHODS.has(request.method)) return next();

  const supplied = request.body?._csrf || request.get("CSRF-Token");
  const expected = request.session.csrfToken;
  const valid =
    typeof supplied === "string" &&
    supplied.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (valid) return next();

  const error = new Error("Invalid CSRF token");
  error.code = "EBADCSRFTOKEN";
  next(error);
}

module.exports = { csrfProtection };
