const session = require("express-session");

class SQLiteSessionStore extends session.Store {
  constructor(database) {
    super();
    this.database = database;
    this.getStatement = database.prepare(
      "SELECT data FROM sessions WHERE sid = ? AND expires_at > ?",
    );
    this.setStatement = database.prepare(`
      INSERT INTO sessions (sid, expires_at, data) VALUES (?, ?, ?)
      ON CONFLICT(sid) DO UPDATE SET expires_at = excluded.expires_at, data = excluded.data
    `);
    this.destroyStatement = database.prepare(
      "DELETE FROM sessions WHERE sid = ?",
    );
    this.cleanupStatement = database.prepare(
      "DELETE FROM sessions WHERE expires_at <= ?",
    );
  }

  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid, Date.now());
      callback(null, row ? JSON.parse(row.data) : null);
    } catch (error) {
      callback(error);
    }
  }

  set(sid, value, callback = () => {}) {
    try {
      const expiresAt = value.cookie?.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + 86400000;
      this.setStatement.run(sid, expiresAt, JSON.stringify(value));
      if (Math.random() < 0.01) this.cleanupStatement.run(Date.now());
      callback();
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.destroyStatement.run(sid);
      callback();
    } catch (error) {
      callback(error);
    }
  }
}

module.exports = { SQLiteSessionStore };
