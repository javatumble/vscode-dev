const session = require("express-session");

class SQLiteSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.getStatement = db.prepare(
      "SELECT data, expires_at FROM sessions WHERE sid = ?",
    );
    this.setStatement = db.prepare(
      "INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at",
    );
    this.deleteStatement = db.prepare("DELETE FROM sessions WHERE sid = ?");
    this.pruneStatement = db.prepare(
      "DELETE FROM sessions WHERE expires_at < ?",
    );
  }

  get(sid, callback) {
    try {
      const row = this.getStatement.get(sid);
      if (!row || row.expires_at < Date.now()) return callback(null, null);
      callback(null, JSON.parse(row.data));
    } catch (error) {
      callback(error);
    }
  }

  set(sid, value, callback = () => {}) {
    try {
      const expiresAt = value.cookie?.expires
        ? new Date(value.cookie.expires).getTime()
        : Date.now() + 86400000;
      this.setStatement.run(sid, JSON.stringify(value), expiresAt);
      if (Math.random() < 0.01) this.pruneStatement.run(Date.now());
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      this.deleteStatement.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, value, callback = () => {}) {
    this.set(sid, value, callback);
  }
}

module.exports = SQLiteSessionStore;
