const { formatMoney, parseMoney } = require("../src/services/money");

describe("money", () => {
  test.each([
    ["0", 0],
    ["12.34", 1234],
    ["$1,234.50", 123450],
    ["-25.10", -2510],
  ])("parses %s into integer minor units", (input, expected) => {
    expect(parseMoney(input)).toBe(expected);
    expect(Number.isInteger(parseMoney(input))).toBe(true);
  });

  test.each(["1.001", "free", "", "Infinity"])(
    "rejects invalid amount %s",
    (input) => {
      expect(() => parseMoney(input)).toThrow();
    },
  );

  test("formats integer minor units", () => {
    expect(formatMoney(123450)).toBe("$1,234.50");
    expect(() => formatMoney(1.5)).toThrow("integer minor units");
  });
});
