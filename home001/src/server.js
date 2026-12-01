const config = require("./config");
const { createApp } = require("./app");

const app = createApp();
const server = app.listen(config.PORT, () =>
  console.log(`Homekeep listening on http://localhost:${config.PORT}`),
);

function shutdown(signal) {
  console.log(`${signal} received; shutting down`);
  server.close(() => {
    app.locals.database.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
