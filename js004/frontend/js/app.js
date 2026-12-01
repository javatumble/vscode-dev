const API_BASE_URL = "http://localhost:5000/api/v1";
const TOKEN_KEY = "taskflow_token";
const THEME_KEY = "taskflow_theme";

const state = {
  token: sessionStorage.getItem(TOKEN_KEY),
  user: null,
  tasks: [],
};

const elements = {
  authView: document.querySelector("#auth-view"),
  dashboardView: document.querySelector("#dashboard-view"),
  loginForm: document.querySelector("#login-form"),
  registerForm: document.querySelector("#register-form"),
  loginTab: document.querySelector("#login-tab"),
  registerTab: document.querySelector("#register-tab"),
  taskForm: document.querySelector("#task-form"),
  taskComposer: document.querySelector("#task-composer"),
  editDialog: document.querySelector("#edit-dialog"),
  editForm: document.querySelector("#edit-form"),
  toastRegion: document.querySelector("#toast-region"),
};

function escapeHtml(value = "") {
  const node = document.createElement("div");
  node.textContent = value;
  return node.innerHTML;
}

function notify(message, type = "success") {
  const toast = document.createElement("div");
  toast.className = `toast${type === "error" ? " toast--error" : ""}`;
  toast.textContent = message;
  elements.toastRegion.append(toast);
  window.setTimeout(() => toast.remove(), 3500);
}

async function apiRequest(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...options.headers };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });
  const payload = await response.json().catch(() => ({}));

  if (response.status === 401 && state.token) {
    signOut(false);
  }
  if (!response.ok) {
    throw new Error(payload.message || "The request could not be completed.");
  }
  return payload;
}

function setFormBusy(form, busy) {
  form
    .querySelectorAll("button, input, textarea, select")
    .forEach((control) => {
      control.disabled = busy;
    });
}

function selectAuthTab(mode) {
  const isLogin = mode === "login";
  elements.loginForm.hidden = !isLogin;
  elements.registerForm.hidden = isLogin;
  elements.loginTab.classList.toggle("is-active", isLogin);
  elements.registerTab.classList.toggle("is-active", !isLogin);
  elements.loginTab.setAttribute("aria-selected", String(isLogin));
  elements.registerTab.setAttribute("aria-selected", String(!isLogin));
}

function setAuthenticatedView(authenticated) {
  elements.authView.hidden = authenticated;
  elements.dashboardView.hidden = !authenticated;
  if (authenticated) {
    const name = state.user.username;
    document.querySelector("#user-name").textContent = name;
    document.querySelector("#user-role").textContent = state.user.role;
    document.querySelector("#user-avatar").textContent = name
      .slice(0, 1)
      .toUpperCase();
  }
}

function formatDueDate(value) {
  if (!value) return "No due date";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function canManage(task) {
  const ownerId = typeof task.owner === "object" ? task.owner._id : task.owner;
  return state.user.role === "admin" || ownerId === state.user.id;
}

function taskCard(task, index) {
  const owner =
    typeof task.owner === "object" ? task.owner.username : state.user.username;
  const actions = canManage(task)
    ? `<div class="task-card__actions"><button type="button" data-action="edit" data-id="${task._id}">Edit</button><button class="danger" type="button" data-action="delete" data-id="${task._id}">Delete</button></div>`
    : "";

  return `<article class="task-card" style="animation-delay:${Math.min(index * 35, 175)}ms">
    <div class="task-card__top"><span class="priority priority--${task.priority}">${escapeHtml(task.priority)}</span><small>${escapeHtml(owner)}</small></div>
    <h3>${escapeHtml(task.title)}</h3>
    <p>${escapeHtml(task.description || "No description provided.")}</p>
    <div class="task-card__meta"><span>Due ${escapeHtml(formatDueDate(task.dueDate))}</span></div>
    ${actions}
  </article>`;
}

function renderTasks() {
  const statuses = ["todo", "in-progress", "completed"];
  statuses.forEach((status) => {
    const tasks = state.tasks.filter((task) => task.status === status);
    const list = document.querySelector(`#${status}-list`);
    document.querySelector(`[data-count="${status}"]`).textContent =
      tasks.length;
    list.innerHTML = tasks.length
      ? tasks.map(taskCard).join("")
      : '<div class="empty-state">No tasks here yet.</div>';
  });
  const openCount = state.tasks.filter(
    (task) => task.status !== "completed",
  ).length;
  document.querySelector("#board-summary").textContent =
    `${openCount} open ${openCount === 1 ? "task" : "tasks"} across your board.`;
}

async function loadTasks() {
  const { data } = await apiRequest("/tasks");
  state.tasks = data.tasks;
  renderTasks();
}

async function handleAuthentication(form, endpoint) {
  if (!form.reportValidity()) return;
  setFormBusy(form, true);
  try {
    const body = Object.fromEntries(new FormData(form));
    const { data } = await apiRequest(`/auth/${endpoint}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    state.token = data.token;
    state.user = data.user;
    sessionStorage.setItem(TOKEN_KEY, state.token);
    form.reset();
    setAuthenticatedView(true);
    await loadTasks();
    notify(endpoint === "register" ? "Account created." : "Welcome back.");
  } catch (error) {
    notify(error.message, "error");
  } finally {
    setFormBusy(form, false);
  }
}

async function createTask(event) {
  event.preventDefault();
  if (!elements.taskForm.reportValidity()) return;
  setFormBusy(elements.taskForm, true);
  try {
    const body = Object.fromEntries(new FormData(elements.taskForm));
    const { data } = await apiRequest("/tasks", {
      method: "POST",
      body: JSON.stringify(body),
    });
    state.tasks.unshift(data.task);
    elements.taskForm.reset();
    elements.taskComposer.hidden = true;
    renderTasks();
    notify("Task created.");
  } catch (error) {
    notify(error.message, "error");
  } finally {
    setFormBusy(elements.taskForm, false);
  }
}

function openEditDialog(task) {
  const form = elements.editForm.elements;
  form.taskId.value = task._id;
  form.title.value = task.title;
  form.description.value = task.description || "";
  form.status.value = task.status;
  form.priority.value = task.priority;
  form.dueDate.value = task.dueDate ? task.dueDate.slice(0, 10) : "";
  elements.editDialog.showModal();
}

async function updateTask(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(elements.editForm));
  const taskId = body.taskId;
  delete body.taskId;
  setFormBusy(elements.editForm, true);
  try {
    const { data } = await apiRequest(`/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    state.tasks = state.tasks.map((task) =>
      task._id === taskId ? data.task : task,
    );
    elements.editDialog.close();
    renderTasks();
    notify("Task updated.");
  } catch (error) {
    notify(error.message, "error");
  } finally {
    setFormBusy(elements.editForm, false);
  }
}

async function handleTaskAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const task = state.tasks.find(
    (candidate) => candidate._id === button.dataset.id,
  );
  if (!task || !canManage(task)) return;
  if (button.dataset.action === "edit") {
    openEditDialog(task);
    return;
  }
  if (!window.confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
  button.disabled = true;
  try {
    await apiRequest(`/tasks/${task._id}`, { method: "DELETE" });
    state.tasks = state.tasks.filter((candidate) => candidate._id !== task._id);
    renderTasks();
    notify("Task deleted.");
  } catch (error) {
    button.disabled = false;
    notify(error.message, "error");
  }
}

function signOut(showNotice = true) {
  sessionStorage.removeItem(TOKEN_KEY);
  state.token = null;
  state.user = null;
  state.tasks = [];
  setAuthenticatedView(false);
  if (showNotice) notify("Signed out.");
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
}

function bindEvents() {
  elements.loginTab.addEventListener("click", () => selectAuthTab("login"));
  elements.registerTab.addEventListener("click", () =>
    selectAuthTab("register"),
  );
  elements.loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleAuthentication(elements.loginForm, "login");
  });
  elements.registerForm.addEventListener("submit", (event) => {
    event.preventDefault();
    handleAuthentication(elements.registerForm, "register");
  });
  elements.taskForm.addEventListener("submit", createTask);
  elements.editForm.addEventListener("submit", updateTask);
  document.querySelector(".board").addEventListener("click", handleTaskAction);
  document.querySelector("#new-task-button").addEventListener("click", () => {
    elements.taskComposer.hidden = false;
    elements.taskForm.elements.title.focus();
  });
  document.querySelector("#close-composer").addEventListener("click", () => {
    elements.taskComposer.hidden = true;
  });
  document.querySelector("#cancel-task").addEventListener("click", () => {
    elements.taskComposer.hidden = true;
    elements.taskForm.reset();
  });
  document
    .querySelector("#logout-button")
    .addEventListener("click", () => signOut());
  document
    .querySelectorAll("[data-theme-toggle]")
    .forEach((button) =>
      button.addEventListener("click", () =>
        applyTheme(
          document.documentElement.dataset.theme === "dark" ? "light" : "dark",
        ),
      ),
    );
}

async function initialize() {
  const preferredTheme =
    localStorage.getItem(THEME_KEY) ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  applyTheme(preferredTheme);
  bindEvents();
  if (!state.token) return;
  try {
    const { data } = await apiRequest("/auth/me");
    state.user = data.user;
    setAuthenticatedView(true);
    await loadTasks();
  } catch {
    signOut(false);
  }
}

initialize();
