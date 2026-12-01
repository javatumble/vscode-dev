const { occurrenceDates } = require("../src/domain/recurrence");

describe("recurrence engine", () => {
  test("clamps monthly dates to the end of short months", () => {
    const entry = {
      recurrence: "monthly",
      start_date: "2026-01-31",
      day_of_month: 31,
      amount_minor: 1000,
    };
    expect(occurrenceDates(entry, "2026-01-01", "2026-04-30")).toEqual([
      { date: "2026-01-31", amount_minor: 1000 },
      { date: "2026-02-28", amount_minor: 1000 },
      { date: "2026-03-31", amount_minor: 1000 },
      { date: "2026-04-30", amount_minor: 1000 },
    ]);
  });

  test("supports explicit last-day schedules in leap years", () => {
    const entry = {
      recurrence: "last_day",
      start_date: "2028-01-01",
      amount_minor: 1,
    };
    expect(
      occurrenceDates(entry, "2028-02-01", "2028-03-31").map(
        (item) => item.date,
      ),
    ).toEqual(["2028-02-29", "2028-03-31"]);
  });

  test("generates weekly dates and applies one-time exceptions", () => {
    const entry = {
      recurrence: "weekly",
      start_date: "2026-10-05",
      weekday: 1,
      amount_minor: 500,
    };
    const exceptions = [
      { occurrence_date: "2026-10-12", action: "skip" },
      {
        occurrence_date: "2026-10-19",
        action: "replace",
        replacement_date: "2026-10-20",
        amount_minor: 650,
      },
    ];
    expect(
      occurrenceDates(entry, "2026-10-01", "2026-10-31", exceptions),
    ).toEqual([
      { date: "2026-10-05", amount_minor: 500 },
      { date: "2026-10-20", amount_minor: 650 },
      { date: "2026-10-26", amount_minor: 500 },
    ]);
  });

  test("emits a one-time entry only inside the requested range", () => {
    const entry = {
      recurrence: "once",
      start_date: "2026-11-04",
      amount_minor: 99,
    };
    expect(occurrenceDates(entry, "2026-11-01", "2026-11-30")).toHaveLength(1);
    expect(occurrenceDates(entry, "2026-12-01", "2026-12-31")).toEqual([]);
  });
});
