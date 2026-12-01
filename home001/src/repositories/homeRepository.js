function createHomeRepository(database) {
  return {
    create({ userId, name, address }) {
      database.exec("BEGIN IMMEDIATE");
      try {
        const now = new Date().toISOString();
        const result = database
          .prepare(
            "INSERT INTO homes (name, address, created_at) VALUES (?, ?, ?)",
          )
          .run(name, address || null, now);
        const homeId = Number(result.lastInsertRowid);
        database
          .prepare(
            "INSERT INTO home_members (home_id, user_id, role, created_at) VALUES (?, ?, ?, ?)",
          )
          .run(homeId, userId, "owner", now);
        database.exec("COMMIT");
        return this.findForMember(homeId, userId);
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
    listForUser(userId) {
      return database
        .prepare(
          `
        SELECT h.*, hm.role FROM homes h JOIN home_members hm ON hm.home_id = h.id
        WHERE hm.user_id = ? ORDER BY h.name
      `,
        )
        .all(userId);
    },
    findForMember(homeId, userId) {
      return database
        .prepare(
          `
        SELECT h.*, hm.role FROM homes h JOIN home_members hm ON hm.home_id = h.id
        WHERE h.id = ? AND hm.user_id = ?
      `,
        )
        .get(homeId, userId);
    },
  };
}

module.exports = { createHomeRepository };
