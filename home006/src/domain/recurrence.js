function parseDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid ISO date: ${value}`);
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
}

function iso(date) {
  return date.toISOString().slice(0, 10);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function occurrenceDates(entry, fromDate, toDate, exceptions = []) {
  const from = parseDate(fromDate);
  const to = parseDate(toDate);
  const start = parseDate(entry.start_date);
  if (from > to) return [];
  const dates = [];

  if (entry.recurrence === "once") {
    if (start >= from && start <= to) dates.push(iso(start));
  } else if (entry.recurrence === "weekly") {
    const cursor = new Date(Math.max(start.getTime(), from.getTime()));
    const target = entry.weekday ?? start.getUTCDay();
    cursor.setUTCDate(
      cursor.getUTCDate() + ((target - cursor.getUTCDay() + 7) % 7),
    );
    while (cursor <= to) {
      dates.push(iso(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    }
  } else {
    const cursor = new Date(
      Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1),
    );
    const finalMonth = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1);
    while (cursor.getTime() <= finalMonth) {
      const year = cursor.getUTCFullYear();
      const month = cursor.getUTCMonth();
      const day =
        entry.recurrence === "last_day"
          ? daysInMonth(year, month)
          : Math.min(
              entry.day_of_month ?? start.getUTCDate(),
              daysInMonth(year, month),
            );
      const candidate = new Date(Date.UTC(year, month, day));
      if (candidate >= start && candidate >= from && candidate <= to)
        dates.push(iso(candidate));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
  }

  const byDate = new Map(
    exceptions.map((exception) => [exception.occurrence_date, exception]),
  );
  return dates
    .flatMap((date) => {
      const exception = byDate.get(date);
      if (!exception) return [{ date, amount_minor: entry.amount_minor }];
      if (exception.action === "skip") return [];
      return [
        {
          date: exception.replacement_date || date,
          amount_minor: exception.amount_minor ?? entry.amount_minor,
        },
      ];
    })
    .filter(
      (occurrence) => occurrence.date >= fromDate && occurrence.date <= toDate,
    )
    .sort((left, right) => left.date.localeCompare(right.date));
}

module.exports = { occurrenceDates };
