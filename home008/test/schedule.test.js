const { DateTime } = require("luxon");
const { generateScheduledDoses } = require("../src/services/schedule");

const base = {
  id: 7,
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  times: ["08:00"],
  timezone: "America/New_York",
};

describe("generateScheduledDoses", () => {
  test("keeps local wall time through spring daylight-saving transition", () => {
    const doses = generateScheduledDoses(base, "2026-03-07", "2026-03-09");
    expect(doses).toHaveLength(3);
    expect(
      doses.map((dose) =>
        DateTime.fromISO(dose.scheduledFor).toUTC().toFormat("HH:mm"),
      ),
    ).toEqual(["13:00", "12:00", "12:00"]);
  });

  test("keeps local wall time through fall daylight-saving transition", () => {
    const doses = generateScheduledDoses(base, "2026-10-31", "2026-11-02");
    expect(
      doses.map((dose) =>
        DateTime.fromISO(dose.scheduledFor).toUTC().toFormat("HH:mm"),
      ),
    ).toEqual(["12:00", "13:00", "13:00"]);
  });

  test("generates multiple daily doses in chronological order", () => {
    const doses = generateScheduledDoses(
      { ...base, times: ["20:00", "08:00", "14:30"] },
      "2026-06-01",
      "2026-06-01",
    );
    expect(
      doses.map((dose) =>
        DateTime.fromISO(dose.scheduledFor)
          .setZone(base.timezone)
          .toFormat("HH:mm"),
      ),
    ).toEqual(["08:00", "14:30", "20:00"]);
  });

  test("includes the prescription end date and nothing after it", () => {
    const doses = generateScheduledDoses(
      { ...base, effectiveTo: "2026-06-02" },
      "2026-06-01",
      "2026-06-04",
    );
    expect(doses.map((dose) => dose.localDate)).toEqual([
      "2026-06-01",
      "2026-06-02",
    ]);
  });

  test("changed prescriptions do not overlap when old schedule ends before new one", () => {
    const oldDoses = generateScheduledDoses(
      { ...base, id: 1, effectiveTo: "2026-06-01" },
      "2026-06-01",
      "2026-06-03",
    );
    const newDoses = generateScheduledDoses(
      { ...base, id: 2, effectiveFrom: "2026-06-02", times: ["09:00"] },
      "2026-06-01",
      "2026-06-03",
    );
    expect(
      [...oldDoses, ...newDoses].map(
        (dose) => `${dose.localDate}:${dose.scheduleId}`,
      ),
    ).toEqual(["2026-06-01:1", "2026-06-02:2", "2026-06-03:2"]);
  });
});
