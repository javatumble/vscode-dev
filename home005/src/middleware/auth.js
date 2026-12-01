const { createHash, randomBytes } = require("node:crypto");

const COOKIE_NAME = "vault_session";

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim().split("="))
      .filter(([key, value]) => key && value)
      .map(([key, value]) => [key, decodeURIComponent(value)]),
  );
}

function sessionHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function sessionMiddleware(db) {
  const findSession =
    db.prepare(`SELECT s.user_id, s.household_id, s.csrf_token, s.expires_at,
      u.email, u.display_name, hm.role, h.name AS household_name
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    JOIN households h ON h.id = s.household_id
    JOIN household_members hm ON hm.household_id = s.household_id AND hm.user_id = s.user_id
    WHERE s.id_hash = ? AND s.expires_at > CURRENT_TIMESTAMP`);
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    const session = token && findSession.get(sessionHash(token));
    if (session) {
      req.sessionToken = token;
      req.user = {
        id: session.user_id,
        householdId: session.household_id,
        email: session.email,
        name: session.display_name,
        role: session.role,
        householdName: session.household_name,
      };
    }
    res.locals.user = req.user || null;
    next();
  };
}

function createSession(db, userId, householdId, ttlMs) {
  const token = randomBytes(32).toString("base64url");
  const csrfToken = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  db.prepare(
    "INSERT INTO sessions (id_hash, user_id, household_id, csrf_token, expires_at) VALUES (?, ?, ?, ?, ?)",
  ).run(sessionHash(token), userId, householdId, csrfToken, expiresAt);
  return { token, expiresAt };
}

function setSessionCookie(res, token, config) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: config.isProduction,
    path: "/",
    maxAge: config.sessionTtlMs,
  });
}

function clearSession(db, req, res, config) {
  if (req.sessionToken)
    db.prepare("DELETE FROM sessions WHERE id_hash = ?").run(
      sessionHash(req.sessionToken),
    );
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    sameSite: "strict",
    secure: config.isProduction,
    path: "/",
  });
}

function requireAuth(req, res, next) {
  if (!req.user) return res.redirect("/login");
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.redirect("/login");
    if (!roles.includes(req.user.role))
      return res
        .status(403)
        .render("error", {
          title: "Access denied",
          message: "Your household role cannot perform this action.",
        });
    next();
  };
}

module.exports = {
  clearSession,
  createSession,
  parseCookies,
  requireAuth,
  requireRole,
  sessionMiddleware,
  setSessionCookie,
};
