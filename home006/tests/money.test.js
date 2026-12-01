const {
  parseMoney,
  formatMoney,
  allocateMoney,
} = require("../src/domain/money");

describe("money", () => {
  test("parses decimal input into integer minor units", () => {
    expect(parseMoney("12")).toBe(1200);
    expect(parseMoney("12.3")).toBe(1230);
    expect(parseMoney("0.09")).toBe(9);
    expect(parseMoney("-1.25")).toBe(-125);
  });

  test("rejects fractional minor units and malformed values", () => {
    expect(() => parseMoney("1.005")).toThrow(/two decimal/);
    expect(() => parseMoney("1e3")).toThrow();
  });

  test("allocates every minor unit deterministically", () => {
    expect(allocateMoney(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocateMoney(1001, [5000, 3000, 2000])).toEqual([501, 300, 200]);
  });

  test("formats only integer minor units", () => {
    expect(formatMoney(1234, "USD")).toBe("$12.34");
    expect(() => formatMoney(12.5)).toThrow(/integer/);
  });
});
