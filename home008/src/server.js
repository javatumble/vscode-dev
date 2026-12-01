require("dotenv").config();
const { openDatabase } = require("./db");
const { createApp } = require("./app");

if (
  process.env.NODE_ENV === "production" &&
  (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
) {
  throw new Error(
    "SESSION_SECRET must contain at least 32 characters in production.",
  );
}

const db = openDatabase();
const app = createApp({ db });
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () =>
  console.log(`PawLog listening on http://localhost:${port}`),
);

function shutdown(signal) {
  console.log(`${signal} received; closing server.`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
