function wouldCreateCycle(db, projectId, taskId, dependsOnTaskId) {
  if (taskId === dependsOnTaskId) return true;
  const tasks = db
    .prepare("SELECT id FROM tasks WHERE project_id = ?")
    .all(projectId);
  const projectTaskIds = new Set(tasks.map(({ id }) => id));
  if (!projectTaskIds.has(taskId) || !projectTaskIds.has(dependsOnTaskId))
    throw new Error("Both tasks must belong to this project.");

  const edges = db
    .prepare(
      `
    SELECT d.task_id, d.depends_on_task_id
    FROM task_dependencies d
    JOIN tasks t ON t.id = d.task_id
    WHERE t.project_id = ?
  `,
    )
    .all(projectId);
  const dependencies = new Map();
  for (const edge of edges) {
    if (!dependencies.has(edge.task_id)) dependencies.set(edge.task_id, []);
    dependencies.get(edge.task_id).push(edge.depends_on_task_id);
  }
  if (!dependencies.has(taskId)) dependencies.set(taskId, []);
  dependencies.get(taskId).push(dependsOnTaskId);

  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dependency of dependencies.get(id) || [])
      if (visit(dependency)) return true;
    visiting.delete(id);
    visited.add(id);
    return false;
  }
  return [...projectTaskIds].some(visit);
}

function addDependency(db, projectId, taskId, dependsOnTaskId) {
  if (wouldCreateCycle(db, projectId, taskId, dependsOnTaskId))
    throw new Error("This dependency would create a cycle.");
  db.prepare(
    "INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES (?, ?)",
  ).run(taskId, dependsOnTaskId);
}

module.exports = { wouldCreateCycle, addDependency };
