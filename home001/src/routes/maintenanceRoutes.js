const express = require("express");
const { requireAuth, requireHomeMember } = require("../middleware/auth");
const { validate } = require("../middleware/validate");
const {
  assetSchema,
  taskSchema,
  completionSchema,
  documentSchema,
} = require("../validation/schemas");

function createMaintenanceRoutes(controller, homeRepository) {
  const router = express.Router();
  router.use(requireAuth);
  router.get("/dashboard", controller.dashboard);
  router.get("/export/tasks.csv", controller.exportCsv);
  router.post(
    "/homes/:homeId/assets",
    requireHomeMember(homeRepository),
    validate(assetSchema),
    controller.createAsset,
  );
  router.get("/assets/:assetId", controller.showAsset);
  router.post(
    "/assets/:assetId/tasks",
    validate(taskSchema),
    controller.createTask,
  );
  router.post(
    "/assets/:assetId/documents",
    validate(documentSchema),
    controller.createDocument,
  );
  router.get("/tasks/:taskId", controller.showTask);
  router.post(
    "/tasks/:taskId/complete",
    validate(completionSchema),
    controller.completeTask,
  );
  return router;
}

module.exports = { createMaintenanceRoutes };
