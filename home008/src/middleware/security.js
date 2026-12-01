const crypto = require("node:crypto");

function csrfProtection(req, res, next) {
  if (!req.session.csrfToken)
    req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
  res.locals.csrfToken = req.session.csrfToken;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const supplied = req.body?._csrf || req.get("x-csrf-token") || "";
  const expected = req.session.csrfToken;
  const suppliedBuffer = Buffer.from(supplied);
  const expectedBuffer = Buffer.from(expected);
  if (
    suppliedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(suppliedBuffer, expectedBuffer)
  ) {
    return res
      .status(403)
      .render("error", {
        title: "Request expired",
        message: "Refresh the page and try again.",
      });
  }
  next();
}

function requireUser(req, res, next) {
  if (!req.session.user) return res.redirect("/login");
  res.locals.user = req.session.user;
  next();
}

const roleRank = { viewer: 0, caregiver: 1, owner: 2 };
function requireRole(minimum) {
  return (req, res, next) => {
    if (
      !req.session.user ||
      roleRank[req.session.user.role] < roleRank[minimum]
    ) {
      return res
        .status(403)
        .render("error", {
          title: "Permission denied",
          message: "Your household role cannot perform this action.",
        });
    }
    next();
  };
}

module.exports = { csrfProtection, requireUser, requireRole };
