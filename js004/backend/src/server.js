require("dotenv").config();

const mongoose = require("mongoose");
const app = require("./app");
const connectDatabase = require("./config/database");

const port = Number(process.env.PORT) || 5000;
let server;

async function start() {
  try {
    await connectDatabase();
    server = app.listen(port, () =>
      console.log(`TaskFlow API listening on port ${port}`),
    );
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exitCode = 1;
  }
}

async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await mongoose.connection.close();
  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (error) => {
  console.error("Unhandled rejection:", error);
  if (server) server.close(() => process.exit(1));
  else process.exit(1);
});

start();
