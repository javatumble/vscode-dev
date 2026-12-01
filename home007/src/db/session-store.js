const session = require("express-session");

class SQLiteSessionStore extends session.Store {
  constructor(database) {
    super();
    this.database = database;
  }

  get(sid, callback) {
    try {
      const row = this.database
        .prepare("SELECT data FROM sessions WHERE sid = ? AND expires_at > ?")
        .get(sid, Date.now());
      callback(null, row ? JSON.parse(row.data) : null);
    } catch (error) {
      callback(error);
    }
  }

  set(sid, value, callback = () => {}) {
    try {
      const expires = value.cookie?.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + 7 * 86400000;
      this.database
        .prepare(
          `
        INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at
      `,
        )
        .run(sid, JSON.stringify(value), expires);
      callback();
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.database.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

module.exports = { SQLiteSessionStore };
