const config = require("../config");
const { openDatabase, migrate } = require("./database");

const database = openDatabase(config.DATABASE_PATH);
migrate(database);
database.close();
console.log(`Migrations applied to ${config.DATABASE_PATH}`);
