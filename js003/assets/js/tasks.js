import { read, write } from "./storage.js";

function canModify(task, user) {
  return user.role === "admin" || task.ownerId === user.id;
}

export function getTasks() {
  return read("tasks", []).sort((first, second) => {
    return new Date(first.dueDate) - new Date(second.dueDate);
  });
}

export function createTask(values, user) {
  const tasks = read("tasks", []);
  const task = {
    id: crypto.randomUUID(),
    title: values.title.trim(),
    description: values.description.trim(),
    dueDate: values.dueDate,
    priority: values.priority,
    status: "todo",
    ownerId: user.id,
    createdAt: new Date().toISOString(),
  };
  write("tasks", [...tasks, task]);
  return task;
}

export function updateTask(id, updates, user) {
  const tasks = read("tasks", []);
  const task = tasks.find((candidate) => candidate.id === id);
  if (!task) throw new Error("Task could not be found.");
  if (!canModify(task, user))
    throw new Error("You can only update your own tasks.");

  const allowedUpdates = {
    title: updates.title?.trim() ?? task.title,
    description: updates.description?.trim() ?? task.description,
    dueDate: updates.dueDate ?? task.dueDate,
    priority: updates.priority ?? task.priority,
    status: updates.status ?? task.status,
    updatedAt: new Date().toISOString(),
  };

  const nextTasks = tasks.map((candidate) =>
    candidate.id === id ? { ...candidate, ...allowedUpdates } : candidate,
  );
  write("tasks", nextTasks);
  return nextTasks.find((candidate) => candidate.id === id);
}

export function deleteTask(id, user) {
  const tasks = read("tasks", []);
  const task = tasks.find((candidate) => candidate.id === id);
  if (!task) throw new Error("Task could not be found.");
  if (!canModify(task, user))
    throw new Error("You can only delete your own tasks.");
  write(
    "tasks",
    tasks.filter((candidate) => candidate.id !== id),
  );
}

export function userCanModify(task, user) {
  return canModify(task, user);
}
