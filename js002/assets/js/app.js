import {
  clearSession,
  getSession,
  getTasks,
  loginUser,
  registerUser,
  saveTasks,
} from "./storage.js";
import { createTask, renderTasks } from "./tasks.js";

const authView = document.querySelector("#auth-view");
const dashboardView = document.querySelector("#dashboard-view");
const loginForm = document.querySelector("#login-form");
const registerForm = document.querySelector("#register-form");
const taskForm = document.querySelector("#task-form");
const taskComposer = document.querySelector("#task-composer");
const newTaskButton = document.querySelector("#new-task-button");
const template = document.querySelector("#task-card-template");

let currentUser = getSession();
let tasks = currentUser ? getTasks(currentUser.email) : [];

document.querySelectorAll("[data-auth-tab]").forEach((tab) => {
  tab.addEventListener("click", () => showAuthTab(tab.dataset.authTab));
  tab.addEventListener("keydown", handleTabKeydown);
});

loginForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuthForm(loginForm, loginUser, "#login-message");
});

registerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitAuthForm(registerForm, registerUser, "#register-message");
});

taskForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const task = createTask(new FormData(taskForm));

  if (!task.title) return;
  tasks = [task, ...tasks];
  persistAndRender();
  taskForm.reset();
  closeComposer();
});

newTaskButton.addEventListener("click", openComposer);
document
  .querySelector("#close-composer-button")
  .addEventListener("click", closeComposer);
document
  .querySelector("#cancel-task-button")
  .addEventListener("click", closeComposer);
document.querySelector("#logout-button").addEventListener("click", () => {
  clearSession();
  currentUser = null;
  tasks = [];
  showView("auth");
  loginForm.reset();
});

function submitAuthForm(form, authenticate, messageSelector) {
  const message = document.querySelector(messageSelector);
  message.textContent = "";

  try {
    currentUser = authenticate(Object.fromEntries(new FormData(form)));
    tasks = getTasks(currentUser.email);
    form.reset();
    showView("dashboard");
  } catch (error) {
    message.textContent =
      error instanceof Error ? error.message : "Unable to continue.";
  }
}

function showAuthTab(tabName) {
  const isLogin = tabName === "login";
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;

  document.querySelectorAll("[data-auth-tab]").forEach((tab) => {
    const selected = tab.dataset.authTab === tabName;
    tab.classList.toggle("is-active", selected);
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  });

  document.querySelector(`#${tabName}-form input`)?.focus();
}

function handleTabKeydown(event) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  const nextTab =
    event.currentTarget.dataset.authTab === "login" ? "register" : "login";
  showAuthTab(nextTab);
}

function showView(view) {
  const showDashboard = view === "dashboard";
  authView.hidden = showDashboard;
  dashboardView.hidden = !showDashboard;

  if (showDashboard) {
    const firstName = currentUser.name.trim().split(/\s+/)[0];
    document.querySelector("#user-name").textContent = firstName;
    document.querySelector("#user-avatar").textContent = firstName
      .charAt(0)
      .toUpperCase();
    document.querySelector("#today-label").textContent =
      new Intl.DateTimeFormat(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      }).format(new Date());
    render();
  }
}

function openComposer() {
  taskComposer.hidden = false;
  newTaskButton.setAttribute("aria-expanded", "true");
  document.querySelector("#task-title").focus();
}

function closeComposer() {
  taskComposer.hidden = true;
  newTaskButton.setAttribute("aria-expanded", "false");
  newTaskButton.focus();
}

function updateTaskStatus(id, status) {
  tasks = tasks.map((task) => (task.id === id ? { ...task, status } : task));
  persistAndRender();
}

function deleteTask(id) {
  tasks = tasks.filter((task) => task.id !== id);
  persistAndRender();
}

function persistAndRender() {
  saveTasks(currentUser.email, tasks);
  render();
}

function render() {
  renderTasks(tasks, {
    template,
    onStatusChange: updateTaskStatus,
    onDelete: deleteTask,
  });
}

showView(currentUser ? "dashboard" : "auth");
