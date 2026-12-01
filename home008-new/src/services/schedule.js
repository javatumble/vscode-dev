const partsFormatter = new Map();

function formatter(timeZone) {
  if (!partsFormatter.has(timeZone)) {
    partsFormatter.set(
      timeZone,
      new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }),
    );
  }
  return partsFormatter.get(timeZone);
}

function zonedParts(date, timeZone) {
  return Object.fromEntries(
    formatter(timeZone)
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
}

function localToUtc(date, time, timeZone) {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute);
  let guess = desired;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = zonedParts(new Date(guess), timeZone);
    const represented = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
    );
    guess += desired - represented;
  }
  const finalParts = zonedParts(new Date(guess), timeZone);
  if (
    finalParts.year !== year ||
    finalParts.month !== month ||
    finalParts.day !== day ||
    finalParts.hour !== hour ||
    finalParts.minute !== minute
  ) {
    throw new Error(`Local time ${date} ${time} does not exist in ${timeZone}`);
  }
  return new Date(guess);
}

function dateRange(startDate, endDate) {
  const dates = [];
  const cursor = new Date(`${startDate}T12:00:00Z`);
  const end = new Date(`${endDate}T12:00:00Z`);
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function generateSchedule(prescription, throughDate) {
  const schedule =
    typeof prescription.schedule_json === "string"
      ? JSON.parse(prescription.schedule_json)
      : prescription.schedule_json;
  if (schedule.asNeeded) return [];
  const endDate = [prescription.end_date, throughDate]
    .filter(Boolean)
    .sort()[0];
  if (endDate < prescription.start_date) return [];
  return dateRange(prescription.start_date, endDate).flatMap((date) =>
    schedule.times.map((time) => ({
      prescriptionId: prescription.id,
      scheduledFor: localToUtc(date, time, prescription.timezone).toISOString(),
    })),
  );
}

function doseState(scheduledFor, event, now = new Date(), lateMinutes = 30) {
  if (event?.event_type === "completed") return "completed";
  if (event?.event_type === "skipped") return "skipped";
  const due = new Date(scheduledFor).getTime();
  const current = now.getTime();
  if (current > due + lateMinutes * 60_000) return "missed";
  if (current > due) return "late";
  return "scheduled";
}

module.exports = { generateSchedule, localToUtc, doseState };
