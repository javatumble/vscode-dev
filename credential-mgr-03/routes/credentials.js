const express = require("express");

const router = express.Router();

router.get("/", (request, response) => {
  response.json({
    message: "Credentials are currently stored in the browser.",
  });
});

router.post("/", (request, response) => {
  response
    .status(201)
    .json({ message: "Credential creation endpoint is ready." });
});

router.put("/:id", (request, response) => {
  response.json({
    message: `Credential ${request.params.id} update endpoint is ready.`,
  });
});

router.delete("/:id", (request, response) => {
  response.json({
    message: `Credential ${request.params.id} delete endpoint is ready.`,
  });
});

module.exports = router;
