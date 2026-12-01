const STATUS_LABELS = {
  todo: "To Do",
  progress: "In Progress",
  completed: "Completed",
};

const PRIORITIES = new Set(["low", "medium", "high"]);

export function createTask(formData) {
  const priority = String(formData.get("priority"));

  return {
    id: crypto.randomUUID(),
    title: String(formData.get("title")).trim(),
    description: String(formData.get("description")).trim(),
    dueDate: String(formData.get("dueDate")),
    priority: PRIORITIES.has(priority) ? priority : "medium",
    status: "todo",
    createdAt: new Date().toISOString(),
  };
}

export function renderTasks(tasks, { template, onStatusChange, onDelete }) {
  document
    .querySelectorAll("[data-task-list]")
    .forEach((list) => list.replaceChildren());

  for (const task of tasks) {
    const list = document.querySelector(`[data-task-list="${task.status}"]`);
    if (!list) continue;

    const card = template.content.firstElementChild.cloneNode(true);
    const title = card.querySelector(".task-title");
    const description = card.querySelector(".task-description");
    const priority = card.querySelector(".priority-badge");
    const date = card.querySelector(".task-date");
    const status = card.querySelector(".status-select");
    const deleteButton = card.querySelector(".task-delete");

    card.dataset.taskId = task.id;
    title.textContent = task.title;
    description.textContent = task.description || "No description";
    priority.textContent = task.priority;
    priority.classList.add(`priority-${task.priority}`);
    date.dateTime = task.dueDate;
    date.textContent = formatDueDate(task.dueDate);
    date.classList.toggle("is-overdue", isOverdue(task));
    status.value = task.status;
    status.setAttribute("aria-label", `Change status for ${task.title}`);
    status.addEventListener("change", () =>
      onStatusChange(task.id, status.value),
    );
    deleteButton.setAttribute("aria-label", `Delete ${task.title}`);
    deleteButton.addEventListener("click", () => onDelete(task.id));

    list.append(card);
  }

  for (const [status, label] of Object.entries(STATUS_LABELS)) {
    const list = document.querySelector(`[data-task-list="${status}"]`);
    const count = tasks.filter((task) => task.status === status).length;
    document.querySelector(`[data-count="${status}"]`).textContent = count;

    if (count === 0) {
      const emptyState = document.createElement("p");
      emptyState.className = "empty-state";
      emptyState.textContent = `No ${label.toLowerCase()} tasks`;
      list.append(emptyState);
    }
  }
}

function formatDueDate(dateValue) {
  const date = new Date(`${dateValue}T00:00:00`);
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
  }).format(date);
}

function isOverdue(task) {
  if (task.status === "completed") return false;
  const endOfDueDate = new Date(`${task.dueDate}T23:59:59`);
  return endOfDueDate < new Date();
}
