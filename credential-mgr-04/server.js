const express = require("express");
const path = require("path");
const credentialsRouter = require("./backend/routes/credentials");
const { initializeDatabase } = require("./backend/database");

const app = express();
const PORT = process.env.PORT || 3000;

initializeDatabase();

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/credentials", credentialsRouter);

app.listen(PORT, () => {
  console.log(`Credential manager is running at http://localhost:${PORT}`);
});

module.exports = app;
