const KEYS = Object.freeze({
  users: "taskflow.users",
  tasks: "taskflow.tasks",
  session: "taskflow.session",
  theme: "taskflow.theme",
});

export function read(key, fallback) {
  try {
    const value = localStorage.getItem(KEYS[key]);
    return value === null ? fallback : JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function write(key, value) {
  localStorage.setItem(KEYS[key], JSON.stringify(value));
}

export function remove(key) {
  localStorage.removeItem(KEYS[key]);
}

export function initializeStore() {
  if (read("users", null) === null) {
    write("users", [
      {
        id: "user-admin",
        name: "Alex Morgan",
        email: "admin@taskflow.dev",
        passwordHash: "admin123",
        role: "admin",
      },
      {
        id: "user-demo",
        name: "Jamie Chen",
        email: "user@taskflow.dev",
        passwordHash: "user123",
        role: "user",
      },
    ]);
  }

  if (read("tasks", null) === null) {
    const today = new Date();
    const dateFromNow = (days) => {
      const date = new Date(today);
      date.setDate(date.getDate() + days);
      return date.toISOString().slice(0, 10);
    };

    write("tasks", [
      {
        id: crypto.randomUUID(),
        title: "Outline launch checklist",
        description: "Capture owners and dependencies for the release.",
        dueDate: dateFromNow(2),
        priority: "high",
        status: "todo",
        ownerId: "user-admin",
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        title: "Review onboarding copy",
        description: "Tighten the empty states and welcome sequence.",
        dueDate: dateFromNow(4),
        priority: "medium",
        status: "in-progress",
        ownerId: "user-demo",
        createdAt: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        title: "Publish weekly summary",
        description: "Share outcomes and next steps with the team.",
        dueDate: dateFromNow(-1),
        priority: "low",
        status: "completed",
        ownerId: "user-demo",
        createdAt: new Date().toISOString(),
      },
    ]);
  }
}
