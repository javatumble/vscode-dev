const express = require("express");
const { requireAuth, requireHomeMember } = require("../middleware/auth");
const { validate } = require("../middleware/validate");
const { homeSchema } = require("../validation/schemas");

function createHomeRoutes(controller, homeRepository) {
  const router = express.Router();
  router.use(requireAuth);
  router.get("/", controller.index);
  router.post("/", validate(homeSchema), controller.create);
  router.get("/:homeId", requireHomeMember(homeRepository), controller.show);
  return router;
}

module.exports = { createHomeRoutes };
