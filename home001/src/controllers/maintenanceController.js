const { tasksToCsv } = require("../services/csvService");

function notFound(next, message) {
  const error = new Error(message);
  error.status = 404;
  next(error);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(value, days) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function createMaintenanceController({ repository, service }) {
  return {
    dashboard(req, res) {
      const status = ["all", "overdue", "upcoming"].includes(req.query.status)
        ? req.query.status
        : "all";
      const search = String(req.query.search || "").slice(0, 100);
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const limit = 20;
      const currentDate = today();
      const tasks = repository.listTasks(req.user.id, {
        status,
        search,
        today: currentDate,
        upcomingDate: addDays(currentDate, 30),
        limit: limit + 1,
        offset: (page - 1) * limit,
      });
      const hasNext = tasks.length > limit;
      if (hasNext) tasks.pop();
      res.render("dashboard", {
        title: "Maintenance dashboard",
        tasks,
        status,
        search,
        page,
        hasNext,
        today: currentDate,
      });
    },
    exportCsv(req, res) {
      const currentDate = today();
      const tasks = repository.listTasks(req.user.id, {
        status: "all",
        search: String(req.query.search || "").slice(0, 100),
        today: currentDate,
        upcomingDate: addDays(currentDate, 30),
        limit: 10000,
        offset: 0,
      });
      res.set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="maintenance-tasks.csv"',
      });
      res.send(`\uFEFF${tasksToCsv(tasks)}`);
    },
    createAsset(req, res) {
      const assetId = repository.createAsset({
        homeId: req.home.id,
        ...req.validated,
      });
      res.redirect(`/assets/${assetId}`);
    },
    showAsset(req, res, next) {
      const asset = repository.findAsset(
        Number(req.params.assetId),
        req.user.id,
      );
      if (!asset) return notFound(next, "Asset not found");
      const tasks = repository.listTasksForAsset(asset.id, req.user.id);
      res.render("assets/show", {
        title: asset.name,
        asset,
        tasks,
        documents: repository.listDocuments(asset.id),
        today: today(),
      });
    },
    createTask(req, res, next) {
      const asset = repository.findAsset(
        Number(req.params.assetId),
        req.user.id,
      );
      if (!asset) return notFound(next, "Asset not found");
      service.createTask(asset.id, req.validated);
      res.redirect(`/assets/${asset.id}`);
    },
    completeTask(req, res, next) {
      const task = repository.findTask(Number(req.params.taskId), req.user.id);
      if (!task) return notFound(next, "Task not found");
      service.completeTask(task, req.user.id, req.validated);
      res.redirect(`/tasks/${task.id}`);
    },
    showTask(req, res, next) {
      const task = repository.findTask(Number(req.params.taskId), req.user.id);
      if (!task) return notFound(next, "Task not found");
      res.render("tasks/show", {
        title: task.title,
        task,
        completions: repository.listCompletions(task.id),
        today: today(),
      });
    },
    createDocument(req, res, next) {
      const asset = repository.findAsset(
        Number(req.params.assetId),
        req.user.id,
      );
      if (!asset) return notFound(next, "Asset not found");
      repository.createDocument({ assetId: asset.id, ...req.validated });
      res.redirect(`/assets/${asset.id}`);
    },
  };
}

module.exports = { createMaintenanceController };
