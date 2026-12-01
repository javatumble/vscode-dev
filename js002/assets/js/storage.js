const STORAGE_KEYS = {
  users: "daymark.users",
  session: "daymark.session",
  tasks: "daymark.tasks",
};

function read(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function registerUser({ name, email, password }) {
  const users = read(STORAGE_KEYS.users, []);
  const normalizedEmail = email.trim().toLowerCase();

  if (users.some((user) => user.email === normalizedEmail)) {
    throw new Error("An account with that email already exists.");
  }

  const user = { name: name.trim(), email: normalizedEmail, password };
  write(STORAGE_KEYS.users, [...users, user]);
  setSession(user);
  return user;
}

export function loginUser({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = read(STORAGE_KEYS.users, []).find(
    (candidate) =>
      candidate.email === normalizedEmail && candidate.password === password,
  );

  if (!user) {
    throw new Error("Email or password is incorrect.");
  }

  setSession(user);
  return user;
}

export function getSession() {
  return read(STORAGE_KEYS.session, null);
}

export function setSession(user) {
  write(STORAGE_KEYS.session, { name: user.name, email: user.email });
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEYS.session);
}

export function getTasks(email) {
  return read(STORAGE_KEYS.tasks, {})[email] ?? [];
}

export function saveTasks(email, tasks) {
  const tasksByUser = read(STORAGE_KEYS.tasks, {});
  tasksByUser[email] = tasks;
  write(STORAGE_KEYS.tasks, tasksByUser);
}
