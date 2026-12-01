const config = require("./config");
const { createApp } = require("./app");

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`Hearth Vault is available at http://localhost:${config.port}`);
});

function shutdown() {
  server.close(() => {
    app.locals.db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
