function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error("Date must use YYYY-MM-DD format");
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error("Date is not valid");
  }
  return date;
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function daysInMonth(year, monthIndex) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

function calculateNextDue(baseDate, recurrenceValue, recurrenceUnit) {
  if (!Number.isInteger(recurrenceValue) || recurrenceValue < 1) {
    throw new Error("Recurrence value must be a positive integer");
  }
  const date = parseDate(baseDate);

  if (recurrenceUnit === "days") {
    date.setUTCDate(date.getUTCDate() + recurrenceValue);
  } else if (recurrenceUnit === "months") {
    const originalDay = date.getUTCDate();
    const targetMonth = date.getUTCMonth() + recurrenceValue;
    date.setUTCDate(1);
    date.setUTCMonth(targetMonth);
    date.setUTCDate(
      Math.min(
        originalDay,
        daysInMonth(date.getUTCFullYear(), date.getUTCMonth()),
      ),
    );
  } else if (recurrenceUnit === "years") {
    const originalMonth = date.getUTCMonth();
    const originalDay = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCFullYear(date.getUTCFullYear() + recurrenceValue);
    date.setUTCMonth(originalMonth);
    date.setUTCDate(
      Math.min(originalDay, daysInMonth(date.getUTCFullYear(), originalMonth)),
    );
  } else {
    throw new Error("Recurrence unit must be days, months, or years");
  }

  return formatDate(date);
}

module.exports = { calculateNextDue };
