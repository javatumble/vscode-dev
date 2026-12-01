const { createHmac, randomBytes } = require("node:crypto");

function parseCookies(header = "") {
  return Object.fromEntries(
    header
      .split(";")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const index = item.indexOf("=");
        return [
          item.slice(0, index),
          decodeURIComponent(item.slice(index + 1)),
        ];
      }),
  );
}

function createSessionMiddleware(db, sessionSecret, options = {}) {
  const clock = options.clock || (() => new Date());
  const ttlMs = options.ttlMs || 7 * 24 * 60 * 60 * 1000;
  const hash = (token) =>
    createHmac("sha256", sessionSecret).update(token).digest("hex");

  return function sessions(req, res, next) {
    const now = clock();
    const token = parseCookies(req.headers.cookie).pawlog_session;
    let session =
      token &&
      db
        .prepare(
          `SELECT sessions.*, users.email, users.display_name,
      household_memberships.role FROM sessions
      LEFT JOIN users ON users.id = sessions.user_id
      LEFT JOIN household_memberships ON household_memberships.user_id = sessions.user_id
        AND household_memberships.household_id = sessions.household_id
      WHERE sessions.id_hash = ? AND sessions.expires_at > ?`,
        )
        .get(hash(token), now.toISOString());

    let rawToken = token;
    if (!session) {
      rawToken = randomBytes(32).toString("base64url");
      session = {
        id_hash: hash(rawToken),
        user_id: null,
        household_id: null,
        csrf_secret: randomBytes(32).toString("hex"),
        expires_at: new Date(now.getTime() + ttlMs).toISOString(),
        created_at: now.toISOString(),
      };
      db.prepare(
        `INSERT INTO sessions
        (id_hash, user_id, household_id, csrf_secret, expires_at, created_at)
        VALUES (@id_hash, @user_id, @household_id, @csrf_secret, @expires_at, @created_at)`,
      ).run(session);
      const secure = options.secure ? "; Secure" : "";
      res.append(
        "Set-Cookie",
        `pawlog_session=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(ttlMs / 1000)}${secure}`,
      );
    }
    req.session = session;
    req.sessionToken = rawToken;
    req.sessionHash = hash(rawToken);
    next();
  };
}

module.exports = { createSessionMiddleware };
