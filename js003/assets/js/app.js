import { getCurrentUser, login, logout, register } from "./auth.js";
import { initializeStore, read, write } from "./storage.js";
import {
  createTask,
  deleteTask,
  getTasks,
  updateTask,
  userCanModify,
} from "./tasks.js";

const STATUS_ORDER = ["todo", "in-progress", "completed"];
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});
let currentUser = null;
let toastTimer;

const elements = {};

function cacheElements() {
  Object.assign(elements, {
    authView: document.querySelector("#auth-view"),
    dashboard: document.querySelector("#dashboard"),
    loginTab: document.querySelector("#login-tab"),
    registerTab: document.querySelector("#register-tab"),
    loginForm: document.querySelector("#login-form"),
    registerForm: document.querySelector("#register-form"),
    taskForm: document.querySelector("#task-form"),
    editForm: document.querySelector("#edit-form"),
    editDialog: document.querySelector("#edit-dialog"),
    taskTemplate: document.querySelector("#task-template"),
    themeToggle: document.querySelector("#theme-toggle"),
    toast: document.querySelector("#toast"),
  });
}

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { "stroke-width": 1.8 } });
}

function showToast(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  toastTimer = setTimeout(
    () => elements.toast.classList.remove("is-visible"),
    2600,
  );
}

function setAuthMode(mode) {
  const isLogin = mode === "login";
  elements.loginTab.setAttribute("aria-selected", String(isLogin));
  elements.registerTab.setAttribute("aria-selected", String(!isLogin));
  elements.loginForm.hidden = !isLogin;
  elements.registerForm.hidden = isLogin;
  const targetForm = isLogin ? elements.loginForm : elements.registerForm;
  targetForm.querySelector("input")?.focus();
}

function getInitials(name) {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function ownerName(ownerId) {
  return (
    read("users", []).find((user) => user.id === ownerId)?.name ?? "Unknown"
  );
}

function dateAtLocalMidnight(value) {
  return new Date(`${value}T00:00:00`);
}

function isOverdue(task) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return (
    task.status !== "completed" && dateAtLocalMidnight(task.dueDate) < today
  );
}

function renderTask(task) {
  const card = elements.taskTemplate.content.firstElementChild.cloneNode(true);
  const canModify = userCanModify(task, currentUser);
  const priority = card.querySelector(".priority-pill");
  const dueDate = card.querySelector(".due-date");
  const moveButton = card.querySelector(".move-button");

  card.dataset.id = task.id;
  priority.dataset.priority = task.priority;
  priority.textContent = task.priority;
  card.querySelector("h3").textContent = task.title;
  card.querySelector(".task-description").textContent =
    task.description || "No description provided.";
  card.querySelector("time").dateTime = task.dueDate;
  card.querySelector("time").textContent = dateFormatter.format(
    dateAtLocalMidnight(task.dueDate),
  );
  card.querySelector(".task-owner").textContent = ownerName(task.ownerId);
  dueDate.classList.toggle("is-overdue", isOverdue(task));

  const nextStatus = STATUS_ORDER[STATUS_ORDER.indexOf(task.status) + 1];
  moveButton.disabled = !canModify || !nextStatus;
  moveButton.hidden = !nextStatus;
  moveButton.setAttribute(
    "aria-label",
    nextStatus === "completed"
      ? "Mark task completed"
      : "Move task to in progress",
  );
  card.querySelector(".edit-button").hidden = !canModify;
  card.querySelector(".delete-button").hidden = !canModify;
  return card;
}

function renderBoard() {
  const tasks = getTasks();
  const grouped = Object.fromEntries(
    STATUS_ORDER.map((status) => [status, []]),
  );
  tasks.forEach((task) => grouped[task.status]?.push(task));

  STATUS_ORDER.forEach((status) => {
    const list = document.querySelector(`#${status}-list`);
    list.replaceChildren(...grouped[status].map(renderTask));
    document.querySelector(`[data-count="${status}"]`).textContent =
      grouped[status].length;
  });

  const completed = grouped.completed.length;
  const percentage = tasks.length
    ? Math.round((completed / tasks.length) * 100)
    : 0;
  const threeDaysFromNow = new Date();
  threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);
  const dueSoon = tasks.filter(
    (task) =>
      task.status !== "completed" &&
      dateAtLocalMidnight(task.dueDate) <= threeDaysFromNow,
  ).length;

  document.querySelector("#total-count").textContent = tasks.length;
  document.querySelector("#due-count").textContent = dueSoon;
  document.querySelector("#progress-label").textContent =
    `${percentage}% complete`;
  document.querySelector("#progress-bar").style.width = `${percentage}%`;
  document
    .querySelector(".progress-track")
    .setAttribute("aria-valuenow", percentage);
  refreshIcons();
}

function showDashboard(user) {
  currentUser = user;
  elements.authView.hidden = true;
  elements.dashboard.hidden = false;
  document.querySelector("#user-name").textContent = user.name;
  document.querySelector("#user-role").textContent = user.role;
  document.querySelector("#user-avatar").textContent = getInitials(user.name);
  document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(
    undefined,
    { weekday: "long", month: "long", day: "numeric" },
  ).format(new Date());
  renderBoard();
}

function showAuthentication() {
  currentUser = null;
  elements.dashboard.hidden = true;
  elements.authView.hidden = false;
  setAuthMode("login");
}

function handleAuthSubmit(event, mode) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const message = form.querySelector("[data-form-message]");
  message.textContent = "";

  try {
    const user =
      mode === "login"
        ? login(formData.get("email"), formData.get("password"))
        : register(
            formData.get("name"),
            formData.get("email"),
            formData.get("password"),
          );
    form.reset();
    showDashboard(user);
    showToast(mode === "login" ? "Welcome back." : "Account created.");
  } catch (error) {
    message.textContent = error.message;
  }
}

function handleTaskSubmit(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  createTask(values, currentUser);
  event.currentTarget.reset();
  renderBoard();
  showToast("Task created.");
}

function openEditDialog(task) {
  Object.entries(task).forEach(([key, value]) => {
    const field = elements.editForm.elements.namedItem(key);
    if (field) field.value = value;
  });
  elements.editDialog.showModal();
}

function handleBoardClick(event) {
  const card = event.target.closest(".task-card");
  const button = event.target.closest("button");
  if (!card || !button) return;
  const task = getTasks().find((candidate) => candidate.id === card.dataset.id);
  if (!task) return;

  try {
    if (button.classList.contains("move-button")) {
      const nextStatus = STATUS_ORDER[STATUS_ORDER.indexOf(task.status) + 1];
      updateTask(task.id, { status: nextStatus }, currentUser);
      renderBoard();
      showToast("Task moved.");
    }

    if (button.classList.contains("edit-button")) openEditDialog(task);

    if (
      button.classList.contains("delete-button") &&
      window.confirm(`Delete “${task.title}”?`)
    ) {
      card.classList.add("is-removing");
      setTimeout(() => {
        try {
          deleteTask(task.id, currentUser);
          renderBoard();
          showToast("Task deleted.");
        } catch (error) {
          showToast(error.message);
        }
      }, 180);
    }
  } catch (error) {
    showToast(error.message);
  }
}

function handleEditSubmit(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(event.currentTarget));
  try {
    updateTask(values.id, values, currentUser);
    elements.editDialog.close();
    renderBoard();
    showToast("Task updated.");
  } catch (error) {
    showToast(error.message);
  }
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  write("theme", theme);
  elements.themeToggle.innerHTML =
    theme === "dark"
      ? '<i data-lucide="sun"></i>'
      : '<i data-lucide="moon"></i>';
  elements.themeToggle.setAttribute(
    "aria-label",
    `Switch to ${theme === "dark" ? "light" : "dark"} theme`,
  );
  refreshIcons();
}

function bindEvents() {
  elements.loginTab.addEventListener("click", () => setAuthMode("login"));
  elements.registerTab.addEventListener("click", () => setAuthMode("register"));
  elements.loginForm.addEventListener("submit", (event) =>
    handleAuthSubmit(event, "login"),
  );
  elements.registerForm.addEventListener("submit", (event) =>
    handleAuthSubmit(event, "register"),
  );
  elements.taskForm.addEventListener("submit", handleTaskSubmit);
  elements.editForm.addEventListener("submit", handleEditSubmit);
  document.querySelector(".board").addEventListener("click", handleBoardClick);
  document.querySelector("#logout-button").addEventListener("click", () => {
    logout();
    showAuthentication();
    showToast("Signed out.");
  });
  document
    .querySelector("#close-dialog")
    .addEventListener("click", () => elements.editDialog.close());
  document
    .querySelector("#cancel-edit")
    .addEventListener("click", () => elements.editDialog.close());
  elements.editDialog.addEventListener("click", (event) => {
    if (event.target === elements.editDialog) elements.editDialog.close();
  });
  elements.themeToggle.addEventListener("click", () =>
    applyTheme(
      document.documentElement.dataset.theme === "dark" ? "light" : "dark",
    ),
  );
}

function initialize() {
  initializeStore();
  cacheElements();
  bindEvents();
  applyTheme(
    read(
      "theme",
      window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light",
    ),
  );
  const user = getCurrentUser();
  user ? showDashboard(user) : showAuthentication();
  refreshIcons();
}

document.addEventListener("DOMContentLoaded", initialize);
