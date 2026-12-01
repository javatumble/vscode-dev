const crypto = require("node:crypto");

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken)
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  res.locals.csrfToken = req.session.csrfToken;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const supplied = String(req.body?._csrf || req.get("x-csrf-token") || "");
  const expected = req.session.csrfToken;
  const valid =
    supplied.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (!valid)
    return res
      .status(403)
      .render("error", {
        title: "Request blocked",
        message: "Your form expired. Refresh the page and try again.",
      });
  next();
}

module.exports = { csrfProtection };
