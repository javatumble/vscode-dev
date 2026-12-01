const {
  aggregateUsage,
  buildIntervals,
  readingDelta,
} = require("../src/services/usage");

describe("usage service", () => {
  test("rejects an unexplained decrease", () => {
    expect(() =>
      readingDelta({ value: 100 }, { value: 90, eventType: "normal" }, 999),
    ).toThrow(/cannot decrease/);
  });

  test("handles rollover and replacement boundaries", () => {
    expect(
      readingDelta({ value: 990 }, { value: 10, eventType: "rollover" }, 1000),
    ).toBe(20);
    expect(
      readingDelta(
        { value: 990 },
        { value: 4, eventType: "replacement" },
        1000,
      ),
    ).toBeNull();
  });

  test("splits irregular intervals over local calendar days", () => {
    const rows = aggregateUsage(
      [
        { value: 10, recordedAt: "2025-01-01T20:00:00Z", eventType: "normal" },
        { value: 30, recordedAt: "2025-01-02T14:00:00Z", eventType: "normal" },
      ],
      { timezone: "America/New_York" },
    );

    expect(rows).toHaveLength(2);
    expect(rows[0].usage).toBeCloseTo(10);
    expect(rows[1].usage).toBeCloseTo(10);
  });

  test("does not bridge a meter replacement", () => {
    const intervals = buildIntervals([
      { value: 100, recordedAt: "2025-01-01T00:00:00Z", eventType: "normal" },
      {
        value: 5,
        recordedAt: "2025-01-02T00:00:00Z",
        eventType: "replacement",
      },
      { value: 12, recordedAt: "2025-01-03T00:00:00Z", eventType: "normal" },
    ]);
    expect(intervals).toHaveLength(1);
    expect(intervals[0].usage).toBe(7);
  });
});
