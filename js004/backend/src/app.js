const cors = require("cors");
const express = require("express");
const helmet = require("helmet");
const morgan = require("morgan");
const authRoutes = require("./routes/authRoutes");
const taskRoutes = require("./routes/taskRoutes");
const { notFound, errorHandler } = require("./middleware/errorHandler");

const app = express();
const allowedOrigins = (process.env.CLIENT_ORIGIN || "http://localhost:5500")
  .split(",")
  .map((origin) => origin.trim());

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PATCH", "DELETE"],
    maxAge: 86400,
  }),
);
app.use(express.json({ limit: "32kb" }));
if (process.env.NODE_ENV === "development") app.use(morgan("dev"));

app.get("/api/v1/health", (_request, response) => {
  response.json({ status: "ok", timestamp: new Date().toISOString() });
});
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/tasks", taskRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
