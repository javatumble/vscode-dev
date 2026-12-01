const { DateTime, Interval } = require("luxon");

function readingDelta(previous, current, rolloverValue) {
  if (current.eventType === "replacement") return null;
  if (current.value >= previous.value) return current.value - previous.value;
  if (current.eventType === "rollover" && rolloverValue != null) {
    return rolloverValue - previous.value + current.value;
  }
  throw new Error(
    "Cumulative readings cannot decrease without a rollover or replacement",
  );
}

function buildIntervals(readings, rolloverValue = null) {
  const sorted = [...readings].sort(
    (a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt),
  );
  const intervals = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    const usage = readingDelta(previous, current, rolloverValue);
    if (usage == null) continue;
    const start = DateTime.fromISO(previous.recordedAt, {
      setZone: true,
    }).toUTC();
    const end = DateTime.fromISO(current.recordedAt, { setZone: true }).toUTC();
    if (!start.isValid || !end.isValid || end <= start)
      throw new Error("Reading timestamps must increase");
    intervals.push({
      start,
      end,
      usage,
      durationMs: end.toMillis() - start.toMillis(),
    });
  }
  return intervals;
}

function aggregateUsage(
  readings,
  { timezone = "UTC", period = "daily", rolloverValue = null } = {},
) {
  const buckets = new Map();
  for (const usageInterval of buildIntervals(readings, rolloverValue)) {
    let cursor = usageInterval.start.setZone(timezone);
    const localEnd = usageInterval.end.setZone(timezone);
    while (cursor < localEnd) {
      const bucketStart =
        period === "monthly" ? cursor.startOf("month") : cursor.startOf("day");
      const bucketEnd =
        period === "monthly"
          ? bucketStart.plus({ months: 1 })
          : bucketStart.plus({ days: 1 });
      const overlap = Interval.fromDateTimes(
        cursor,
        localEnd < bucketEnd ? localEnd : bucketEnd,
      );
      const share = overlap.length("milliseconds") / usageInterval.durationMs;
      const key = bucketStart
        .toISODate()
        .slice(0, period === "monthly" ? 7 : 10);
      buckets.set(key, (buckets.get(key) || 0) + usageInterval.usage * share);
      cursor = overlap.end;
    }
  }
  return [...buckets.entries()].map(([periodStart, usage]) => ({
    periodStart,
    usage,
  }));
}

module.exports = { aggregateUsage, buildIntervals, readingDelta };
