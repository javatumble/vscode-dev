const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

function mondayOf(value = new Date()) {
  const date = new Date(
    `${typeof value === "string" ? value : isoDate(value)}T12:00:00Z`,
  );
  if (Number.isNaN(date.getTime())) return mondayOf(new Date());
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return isoDate(date);
}

function weekFor(value) {
  const monday = new Date(`${mondayOf(value)}T12:00:00Z`);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setUTCDate(monday.getUTCDate() + index);
    return { date: isoDate(date), name: DAY_NAMES[date.getUTCDay()] };
  });
}

module.exports = { mondayOf, weekFor };
