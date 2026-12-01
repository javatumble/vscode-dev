const KEYS = {
  users: "taskflow_local_users",
  tasks: "taskflow_local_tasks",
  session: "taskflow_local_session",
  theme: "taskflow_theme",
};

const state = {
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

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function mockHash(password) {
  return `mock$${password}`;
}

function seedUsers() {
  if (read(KEYS.users, []).length) return;
  write(KEYS.users, [
    {
      id: "admin-1",
      username: "Alex Admin",
      email: "admin@taskflow.local",
      passwordHash: mockHash("admin123"),
      role: "admin",
    },
    {
      id: "user-1",
      username: "Uma User",
      email: "user@taskflow.local",
      passwordHash: mockHash("user1234"),
      role: "user",
    },
  ]);
}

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
  if (!authenticated) return;
  document.querySelector("#user-name").textContent = state.user.username;
  document.querySelector("#user-role").textContent = state.user.role;
  document.querySelector("#user-avatar").textContent =
    state.user.username[0].toUpperCase();
}

function canManage(task) {
  return state.user.role === "admin" || task.ownerId === state.user.id;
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

function taskCard(task, index) {
  const owner = read(KEYS.users, []).find((user) => user.id === task.ownerId);
  const actions = canManage(task)
    ? `<div class="task-card__actions"><button type="button" data-action="edit" data-id="${task.id}">Edit</button><button class="danger" type="button" data-action="delete" data-id="${task.id}">Delete</button></div>`
    : "";
  return `<article class="task-card" style="animation-delay:${Math.min(index * 35, 175)}ms">
    <div class="task-card__top"><span class="priority priority--${task.priority}">${escapeHtml(task.priority)}</span><small>${escapeHtml(owner?.username || "Unknown")}</small></div>
    <h3>${escapeHtml(task.title)}</h3>
    <p>${escapeHtml(task.description || "No description provided.")}</p>
    <div class="task-card__meta"><span>Due ${escapeHtml(formatDueDate(task.dueDate))}</span></div>
    ${actions}
  </article>`;
}

function renderTasks() {
  state.tasks = read(KEYS.tasks, []);
  ["todo", "in-progress", "completed"].forEach((status) => {
    const tasks = state.tasks.filter((task) => task.status === status);
    document.querySelector(`[data-count="${status}"]`).textContent =
      tasks.length;
    document.querySelector(`#${status}-list`).innerHTML = tasks.length
      ? tasks.map(taskCard).join("")
      : '<div class="empty-state">No tasks here yet.</div>';
  });
  const openCount = state.tasks.filter(
    (task) => task.status !== "completed",
  ).length;
  document.querySelector("#board-summary").textContent =
    `${openCount} open ${openCount === 1 ? "task" : "tasks"} across the board.`;
}

function login(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(elements.loginForm));
  const user = read(KEYS.users, []).find(
    (candidate) =>
      candidate.email === values.email.toLowerCase() &&
      candidate.passwordHash === mockHash(values.password),
  );
  if (!user) return notify("Email or password is incorrect.", "error");
  state.user = user;
  write(KEYS.session, { userId: user.id });
  elements.loginForm.reset();
  setAuthenticatedView(true);
  renderTasks();
  return notify("Welcome back.");
}

function register(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(elements.registerForm));
  const users = read(KEYS.users, []);
  if (users.some((user) => user.email === values.email.toLowerCase())) {
    notify("An account with that email already exists.", "error");
    return;
  }
  const user = {
    id: crypto.randomUUID(),
    username: values.username.trim(),
    email: values.email.toLowerCase(),
    passwordHash: mockHash(values.password),
    role: "user",
  };
  users.push(user);
  write(KEYS.users, users);
  write(KEYS.session, { userId: user.id });
  state.user = user;
  elements.registerForm.reset();
  setAuthenticatedView(true);
  renderTasks();
  notify("Account created.");
}

function createTask(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(elements.taskForm));
  const tasks = read(KEYS.tasks, []);
  tasks.unshift({
    id: crypto.randomUUID(),
    title: values.title.trim(),
    description: values.description.trim(),
    dueDate: values.dueDate || null,
    priority: values.priority,
    status: "todo",
    ownerId: state.user.id,
    createdAt: new Date().toISOString(),
  });
  write(KEYS.tasks, tasks);
  elements.taskForm.reset();
  elements.taskComposer.hidden = true;
  renderTasks();
  notify("Task created.");
}

function openEditDialog(task) {
  const form = elements.editForm.elements;
  form.taskId.value = task.id;
  form.title.value = task.title;
  form.description.value = task.description || "";
  form.status.value = task.status;
  form.priority.value = task.priority;
  form.dueDate.value = task.dueDate || "";
  elements.editDialog.showModal();
}

function updateTask(event) {
  event.preventDefault();
  const values = Object.fromEntries(new FormData(elements.editForm));
  const task = state.tasks.find((candidate) => candidate.id === values.taskId);
  if (!task || !canManage(task))
    return notify("You cannot edit this task.", "error");
  Object.assign(task, {
    title: values.title.trim(),
    description: values.description.trim(),
    status: values.status,
    priority: values.priority,
    dueDate: values.dueDate || null,
  });
  write(KEYS.tasks, state.tasks);
  elements.editDialog.close();
  renderTasks();
  return notify("Task updated.");
}

function handleTaskAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const task = state.tasks.find(
    (candidate) => candidate.id === button.dataset.id,
  );
  if (!task || !canManage(task)) return;
  if (button.dataset.action === "edit") return openEditDialog(task);
  if (!window.confirm(`Delete “${task.title}”? This cannot be undone.`)) return;
  write(
    KEYS.tasks,
    state.tasks.filter((candidate) => candidate.id !== task.id),
  );
  renderTasks();
  return notify("Task deleted.");
}

function signOut() {
  localStorage.removeItem(KEYS.session);
  state.user = null;
  setAuthenticatedView(false);
  notify("Signed out.");
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(KEYS.theme, theme);
}

function bindEvents() {
  elements.loginTab.addEventListener("click", () => selectAuthTab("login"));
  elements.registerTab.addEventListener("click", () =>
    selectAuthTab("register"),
  );
  elements.loginForm.addEventListener("submit", login);
  elements.registerForm.addEventListener("submit", register);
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
  document.querySelector("#logout-button").addEventListener("click", signOut);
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

function initialize() {
  seedUsers();
  applyTheme(
    localStorage.getItem(KEYS.theme) ||
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
  );
  bindEvents();
  const session = read(KEYS.session, null);
  state.user =
    read(KEYS.users, []).find((user) => user.id === session?.userId) || null;
  if (state.user) {
    setAuthenticatedView(true);
    renderTasks();
  }
}

initialize();
