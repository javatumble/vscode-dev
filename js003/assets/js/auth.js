import { read, remove, write } from "./storage.js";

export function getCurrentUser() {
  const session = read("session", null);
  if (!session) return null;
  return read("users", []).find((user) => user.id === session.userId) ?? null;
}

export function login(email, password) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = read("users", []).find(
    (candidate) => candidate.email === normalizedEmail,
  );

  if (!user || user.passwordHash !== password) {
    throw new Error("Email or password is incorrect.");
  }

  write("session", { userId: user.id, signedInAt: new Date().toISOString() });
  return user;
}

export function register(name, email, password) {
  const users = read("users", []);
  const normalizedEmail = email.trim().toLowerCase();

  if (users.some((user) => user.email === normalizedEmail)) {
    throw new Error("An account already exists for this email.");
  }

  const user = {
    id: crypto.randomUUID(),
    name: name.trim(),
    email: normalizedEmail,
    passwordHash: password,
    role: "user",
  };

  write("users", [...users, user]);
  write("session", { userId: user.id, signedInAt: new Date().toISOString() });
  return user;
}

export function logout() {
  remove("session");
}
