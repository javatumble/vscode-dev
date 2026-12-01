const { createDatabase, migrate } = require("./index");

const db = createDatabase();
migrate(db);
db.close();
console.log("Migrations complete.");
