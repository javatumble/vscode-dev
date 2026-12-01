const express = require("express");
const path = require("path");
const credentialsRouter = require("./routes/credentials");

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/api/credentials", credentialsRouter);

if (require.main === module) {
  app.listen(port, () => {
    console.log(`Credential manager running at http://localhost:${port}`);
  });
}

module.exports = app;
