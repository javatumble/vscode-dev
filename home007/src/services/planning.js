const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || ""))
    throw new TypeError("Date must use YYYY-MM-DD");
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new TypeError("Date is not valid");
  }
  return date;
}

function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(value, days) {
  const date =
    typeof value === "string" ? parseDate(value) : new Date(value.getTime());
  date.setUTCDate(date.getUTCDate() + days);
  return formatDate(date);
}

function offsetWindow(anchor, firstWeeks, secondWeeks) {
  if (firstWeeks == null || secondWeeks == null || !anchor) return null;
  const dates = [
    addDays(anchor, firstWeeks * 7),
    addDays(anchor, secondWeeks * 7),
  ].sort();
  return { start: dates[0], end: dates[1] };
}

function calculatePlantingWindows(garden, crop) {
  const frost = garden.last_frost_date;
  return {
    indoor: offsetWindow(
      frost,
      -crop.indoor_start_min_weeks,
      -crop.indoor_start_max_weeks,
    ),
    transplant: offsetWindow(
      frost,
      crop.transplant_min_weeks,
      crop.transplant_max_weeks,
    ),
    direct: offsetWindow(
      frost,
      crop.direct_sow_start_weeks,
      crop.direct_sow_end_weeks,
    ),
  };
}

function expectedHarvestDate(plantingDate, maturityDays) {
  if (!plantingDate || maturityDays == null) return null;
  return addDays(plantingDate, Number(maturityDays));
}

function successionDates(startDate, endDate, intervalDays) {
  if (!Number.isInteger(intervalDays) || intervalDays <= 0)
    throw new RangeError("Interval must be a positive integer");
  const end = parseDate(endDate);
  const dates = [];
  for (
    let current = parseDate(startDate);
    current <= end;
    current = new Date(current.getTime() + intervalDays * DAY_MS)
  ) {
    dates.push(formatDate(current));
  }
  return dates;
}

function recurringDates(startDate, recurrenceDays, throughDate) {
  return successionDates(startDate, throughDate, recurrenceDays);
}

module.exports = {
  addDays,
  calculatePlantingWindows,
  expectedHarvestDate,
  formatDate,
  parseDate,
  recurringDates,
  successionDates,
};
