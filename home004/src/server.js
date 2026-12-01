const { createApp } = require("./app");

const app = createApp();
const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () =>
  console.log(`Utility Watch listening on http://localhost:${port}`),
);

function shutdown(signal) {
  console.log(`${signal} received, shutting down.`);
  server.close(() => {
    app.locals.database.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
