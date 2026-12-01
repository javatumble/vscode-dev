function createUserRepository(database) {
  return {
    create({ email, passwordHash, name }) {
      const result = database
        .prepare(
          `
        INSERT INTO users (email, password_hash, name, created_at) VALUES (?, ?, ?, ?)
      `,
        )
        .run(email, passwordHash, name, new Date().toISOString());
      return this.findById(Number(result.lastInsertRowid));
    },
    findByEmail(email) {
      return database
        .prepare("SELECT * FROM users WHERE email = ? COLLATE NOCASE")
        .get(email);
    },
    findById(id) {
      return database
        .prepare("SELECT id, email, name, created_at FROM users WHERE id = ?")
        .get(id);
    },
  };
}

module.exports = { createUserRepository };
