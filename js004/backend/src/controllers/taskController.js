const Task = require("../models/Task");
const AppError = require("../utils/appError");

const EDITABLE_FIELDS = [
  "title",
  "description",
  "status",
  "priority",
  "dueDate",
];

function scopeFor(user) {
  return user.role === "admin" ? {} : { owner: user._id };
}

function editableValues(body) {
  return Object.fromEntries(
    Object.entries(body).filter(([key]) => EDITABLE_FIELDS.includes(key)),
  );
}

async function getTasks(request, response, next) {
  try {
    const filters = scopeFor(request.user);
    if (["todo", "in-progress", "completed"].includes(request.query.status)) {
      filters.status = request.query.status;
    }
    if (["low", "medium", "high"].includes(request.query.priority)) {
      filters.priority = request.query.priority;
    }

    const tasks = await Task.find(filters)
      .populate("owner", "username email")
      .sort({ createdAt: -1 });
    response.json({
      status: "success",
      results: tasks.length,
      data: { tasks },
    });
  } catch (error) {
    next(error);
  }
}

async function getTask(request, response, next) {
  try {
    const task = await Task.findOne({
      _id: request.params.id,
      ...scopeFor(request.user),
    }).populate("owner", "username email");
    if (!task) return next(new AppError("Task not found", 404));
    return response.json({ status: "success", data: { task } });
  } catch (error) {
    return next(error);
  }
}

async function createTask(request, response, next) {
  try {
    const task = await Task.create({
      ...editableValues(request.body),
      owner: request.user._id,
    });
    await task.populate("owner", "username email");
    response.status(201).json({ status: "success", data: { task } });
  } catch (error) {
    next(error);
  }
}

async function updateTask(request, response, next) {
  try {
    const updates = editableValues(request.body);
    if (Object.keys(updates).length === 0) {
      return next(new AppError("No editable task fields were supplied", 400));
    }
    const task = await Task.findOneAndUpdate(
      { _id: request.params.id, ...scopeFor(request.user) },
      updates,
      { new: true, runValidators: true },
    ).populate("owner", "username email");
    if (!task) return next(new AppError("Task not found", 404));
    return response.json({ status: "success", data: { task } });
  } catch (error) {
    return next(error);
  }
}

async function deleteTask(request, response, next) {
  try {
    const task = await Task.findOneAndDelete({
      _id: request.params.id,
      ...scopeFor(request.user),
    });
    if (!task) return next(new AppError("Task not found", 404));
    return response.status(204).send();
  } catch (error) {
    return next(error);
  }
}

module.exports = { getTasks, getTask, createTask, updateTask, deleteTask };
