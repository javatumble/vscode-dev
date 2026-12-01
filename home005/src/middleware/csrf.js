const { randomBytes, timingSafeEqual } = require("node:crypto");
const { parseCookies } = require("./auth");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function safeEqual(left, right) {
  if (!left || !right) return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function csrfProtection(config) {
  return (req, res, next) => {
    let token = parseCookies(req.headers.cookie).vault_csrf;
    if (!token) {
      token = randomBytes(32).toString("base64url");
      res.cookie("vault_csrf", token, {
        sameSite: "strict",
        secure: config.isProduction,
        path: "/",
      });
    }
    req.csrfToken = token;
    res.locals.csrfToken = token;
    if (SAFE_METHODS.has(req.method)) return next();
    if (req.is("multipart/form-data") && req.body === undefined) return next();
    const submitted = req.body?._csrf || req.get("x-csrf-token");
    if (!safeEqual(token, submitted)) {
      return res
        .status(403)
        .render("error", {
          title: "Request blocked",
          message:
            "The security token was missing or expired. Go back, refresh, and try again.",
        });
    }
    next();
  };
}

module.exports = { csrfProtection };
