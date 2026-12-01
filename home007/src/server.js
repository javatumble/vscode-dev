const { createApp } = require("./app");
const { openDatabase } = require("./db");

const port = Number(process.env.PORT) || 3000;
const database = openDatabase();
const server = createApp({ database }).listen(port, () => {
  console.log(`Garden planner listening on http://localhost:${port}`);
});

function shutdown(signal) {
  console.log(`${signal} received, closing server`);
  server.close((error) => {
    database.close();
    process.exit(error ? 1 : 0);
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
