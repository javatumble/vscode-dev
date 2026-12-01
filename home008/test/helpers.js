const { openDatabase, migrate } = require("../src/db");

function testDatabase() {
  const db = openDatabase(":memory:");
  migrate(db);
  return db;
}

module.exports = { testDatabase };
