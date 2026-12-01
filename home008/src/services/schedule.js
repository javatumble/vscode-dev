const { DateTime } = require("luxon");

function generateScheduledDoses(schedule, rangeStart, rangeEnd) {
  const start = DateTime.fromISO(rangeStart, {
    zone: schedule.timezone,
  }).startOf("day");
  const end = DateTime.fromISO(rangeEnd, { zone: schedule.timezone }).endOf(
    "day",
  );
  const effectiveStart = DateTime.fromISO(schedule.effectiveFrom, {
    zone: schedule.timezone,
  }).startOf("day");
  const effectiveEnd = schedule.effectiveTo
    ? DateTime.fromISO(schedule.effectiveTo, { zone: schedule.timezone }).endOf(
        "day",
      )
    : end;
  const firstDay = DateTime.max(start, effectiveStart);
  const lastDay = DateTime.min(end, effectiveEnd);
  if (!firstDay.isValid || !lastDay.isValid || firstDay > lastDay) return [];

  const times = [...schedule.times].sort();
  const doses = [];
  for (
    let day = firstDay.startOf("day");
    day <= lastDay;
    day = day.plus({ days: 1 }).startOf("day")
  ) {
    for (const time of times) {
      const [hour, minute] = time.split(":").map(Number);
      const local = day.set({ hour, minute, second: 0, millisecond: 0 });
      if (local.isValid) {
        doses.push({
          scheduleId: schedule.id,
          scheduledFor: local.toUTC().toISO(),
          localDate: day.toISODate(),
        });
      }
    }
  }
  return doses;
}

function materializeSchedules(db, schedules, rangeStart, rangeEnd) {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO scheduled_doses (schedule_id, scheduled_for, local_date)
    VALUES (@scheduleId, @scheduledFor, @localDate)
  `);
  const write = db.transaction(() => {
    for (const schedule of schedules) {
      for (const dose of generateScheduledDoses(schedule, rangeStart, rangeEnd))
        insert.run(dose);
    }
  });
  write();
}

module.exports = { generateScheduledDoses, materializeSchedules };
