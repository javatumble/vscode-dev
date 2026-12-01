const express = require("express");

const router = express.Router();

router.get("/", (request, response) => {
  response.json({
    message: "Credentials fetched successfully",
    credentials: [],
  });
});

router.post("/", (request, response) => {
  response
    .status(201)
    .json({
      message: "Credential created successfully",
      credential: request.body,
    });
});

router.put("/:id", (request, response) => {
  response.json({
    message: `Credential ${request.params.id} updated successfully`,
    credential: request.body,
  });
});

router.delete("/:id", (request, response) => {
  response.json({
    message: `Credential ${request.params.id} deleted successfully`,
  });
});

module.exports = router;
