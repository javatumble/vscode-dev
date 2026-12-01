const {
  addDays,
  calculatePlantingWindows,
  expectedHarvestDate,
  parseDate,
  recurringDates,
  successionDates,
} = require("../src/services/planning");
const { compareYield } = require("../src/services/yields");

describe("planting date calculations", () => {
  const crop = {
    indoor_start_min_weeks: 8,
    indoor_start_max_weeks: 6,
    transplant_min_weeks: -1,
    transplant_max_weeks: 2,
    direct_sow_start_weeks: -3,
    direct_sow_end_weeks: 4,
  };

  it("calculates windows around the configured frost date", () => {
    expect(
      calculatePlantingWindows(
        { last_frost_date: "2026-05-10", hemisphere: "north" },
        crop,
      ),
    ).toEqual({
      indoor: { start: "2026-03-15", end: "2026-03-29" },
      transplant: { start: "2026-05-03", end: "2026-05-24" },
      direct: { start: "2026-04-19", end: "2026-06-07" },
    });
  });

  it("uses actual frost dates across southern-hemisphere year boundaries", () => {
    const windows = calculatePlantingWindows(
      { last_frost_date: "2027-01-10", hemisphere: "south" },
      crop,
    );
    expect(windows.indoor).toEqual({ start: "2026-11-15", end: "2026-11-29" });
  });

  it("handles leap years without local timezone drift", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
  });

  it("returns no harvest date when maturity is unknown", () => {
    expect(expectedHarvestDate("2026-04-01", null)).toBeNull();
    expect(expectedHarvestDate("2026-12-15", 30)).toBe("2027-01-14");
  });

  it("rejects calendar dates that do not exist", () => {
    expect(() => parseDate("2026-02-29")).toThrow("Date is not valid");
  });
});

describe("recurring plans and yield comparison", () => {
  it("builds succession and care dates through an inclusive end date", () => {
    expect(successionDates("2026-03-20", "2026-04-20", 14)).toEqual([
      "2026-03-20",
      "2026-04-03",
      "2026-04-17",
    ]);
    expect(recurringDates("2026-12-20", 10, "2027-01-15")).toEqual([
      "2026-12-20",
      "2026-12-30",
      "2027-01-09",
    ]);
  });

  it("compares expected and actual yield", () => {
    expect(compareYield(4, 2.5, 12)).toEqual({
      expected: 10,
      actual: 12,
      difference: 2,
      percent: 20,
    });
    expect(compareYield(4, null, 12).expected).toBeNull();
  });
});
