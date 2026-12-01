const { generateRotation } = require("../src/services/scheduler");

const days = ["2026-11-02", "2026-11-03", "2026-11-04"];
const members = [
  { id: 1, age: 40, availableDays: days },
  { id: 2, age: 15, availableDays: days },
];

test("returns no assignments for an empty household", () => {
  expect(
    generateRotation({ members: [], chores: [], seed: "a", weekDays: days }),
  ).toEqual([]);
});

test("does not assign an ineligible member", () => {
  const result = generateRotation({
    members,
    chores: [{ id: 1, points: 5, minAge: 18, preferredDays: [days[0]] }],
    seed: "a",
    weekDays: days,
  });
  expect(result[0].memberId).toBe(1);
});

test("balances uneven starting workloads", () => {
  const result = generateRotation({
    members: [{ ...members[0], currentPoints: 8 }, members[1]],
    chores: [{ id: 1, points: 3, preferredDays: [days[0]] }],
    seed: "a",
    weekDays: days,
  });
  expect(result[0].memberId).toBe(2);
});

test("avoids repeating a chore when workloads are tied", () => {
  const result = generateRotation({
    members,
    chores: [{ id: 1, points: 3, preferredDays: [days[0]] }],
    history: [{ memberId: 1, choreId: 1, weekStart: "2026-10-26" }],
    seed: "a",
    weekDays: days,
  });
  expect(result[0].memberId).toBe(2);
});

test("resolves ties reproducibly from the seed", () => {
  const input = {
    members,
    chores: [{ id: 1, points: 3 }],
    seed: "fixed",
    weekDays: days,
  };
  expect(generateRotation(input)).toEqual(generateRotation(input));
});
