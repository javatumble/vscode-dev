require("dotenv").config();
const { openDatabase, migrate } = require("./index");

const db = openDatabase();
migrate(db);
db.close();
console.log("Migrations complete.");
