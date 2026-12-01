const { createApp } = require("./app");

const port = Number(process.env.PORT || 3000);
createApp().listen(port, () =>
  console.log(`Chore board listening on http://localhost:${port}`),
);
