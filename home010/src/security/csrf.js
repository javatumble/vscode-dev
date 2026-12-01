const { randomBytes, timingSafeEqual } = require("node:crypto");

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken)
    req.session.csrfToken = randomBytes(32).toString("hex");
  res.locals.csrfToken = req.session.csrfToken;
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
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
            "The security token was missing or expired. Please go back and try again.",
        });
  }
  next();
}

module.exports = { csrfProtection };
