const { createApp } = require("./app");

const port = Number(process.env.PORT) || 3000;
const app = createApp();

app.listen(port, "127.0.0.1", () => {
  console.log(`Finance dashboard available at http://127.0.0.1:${port}`);
});
