const { calculateNextDue } = require("./recurrenceService");

function toCents(value) {
  return value === "" || value == null ? null : Math.round(Number(value) * 100);
}

function createMaintenanceService(repository) {
  return {
    createTask(assetId, values) {
      const nextDueOn = values.lastCompletedOn
        ? calculateNextDue(
            values.lastCompletedOn,
            values.recurrenceValue,
            values.recurrenceUnit,
          )
        : values.firstDueOn;
      return repository.createTask({
        assetId,
        ...values,
        nextDueOn,
        estimatedCostCents: toCents(values.estimatedCost),
      });
    },
    completeTask(task, userId, values) {
      const nextDueOn = calculateNextDue(
        values.completedOn,
        task.recurrence_value,
        task.recurrence_unit,
      );
      repository.completeTask({
        taskId: task.id,
        userId,
        ...values,
        costCents: toCents(values.cost),
        nextDueOn,
      });
      return nextDueOn;
    },
  };
}

module.exports = { createMaintenanceService };
