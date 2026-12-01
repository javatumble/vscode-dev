const { openDatabase, migrate } = require("../src/db");

const db = openDatabase();
migrate(db);
db.close();
console.log("Migrations complete.");
