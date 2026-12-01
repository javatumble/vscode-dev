function escapeCsv(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function tasksToCsv(tasks) {
  const headers = [
    "Home",
    "Asset",
    "Task",
    "Next due",
    "Last completed",
    "Recurrence",
    "Estimated cost",
    "Service provider",
  ];
  const rows = tasks.map((task) => [
    task.home_name,
    task.asset_name,
    task.title,
    task.next_due_on,
    task.last_completed_on,
    `${task.recurrence_value} ${task.recurrence_unit}`,
    task.estimated_cost_cents == null
      ? ""
      : (task.estimated_cost_cents / 100).toFixed(2),
    task.service_provider,
  ]);
  return [headers, ...rows]
    .map((row) => row.map(escapeCsv).join(","))
    .join("\r\n");
}

module.exports = { tasksToCsv };
