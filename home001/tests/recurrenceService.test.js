const { calculateNextDue } = require("../src/services/recurrenceService");

describe("calculateNextDue", () => {
  test("adds days across a month boundary", () => {
    expect(calculateNextDue("2025-01-30", 3, "days")).toBe("2025-02-02");
  });

  test("clamps month-end to the last valid target day", () => {
    expect(calculateNextDue("2025-01-31", 1, "months")).toBe("2025-02-28");
    expect(calculateNextDue("2024-01-31", 1, "months")).toBe("2024-02-29");
  });

  test("clamps leap day when adding a year", () => {
    expect(calculateNextDue("2024-02-29", 1, "years")).toBe("2025-02-28");
    expect(calculateNextDue("2024-02-29", 4, "years")).toBe("2028-02-29");
  });

  test("rejects invalid dates and recurrence values", () => {
    expect(() => calculateNextDue("2025-02-29", 1, "years")).toThrow(
      "Date is not valid",
    );
    expect(() => calculateNextDue("2025-01-01", 0, "days")).toThrow(
      "positive integer",
    );
  });
});
