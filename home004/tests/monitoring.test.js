const { DateTime } = require('luxon');
const { detectAnomalies } = require('../src/services/anomalies');
const { estimateCost } = require('../src/services/costs');

test('spike alerts explain the baseline and configured multiplier', () => {
  const result = detectAnomalies([
    { periodStart: '2025-01-01', usage: 10 },
    { periodStart: '2025-01-02', usage: 12 },
    { periodStart: '2025-01-03', usage: 30 }
  ], { baselineDays: 14, spikeMultiplier: 2, minimumUsage: 5, leakDays: 3 }, 'electricity');
  expect(result[0]).toMatchObject({ type: 'spike', threshold: 22 });
  expect(result[0].explanation).toMatch(/2-day average/);
});

test('water leak rule requires consecutive use above the floor', () => {
  const result = detectAnomalies([
    { periodStart: '2025-01-01', usage: 4 },
    { periodStart: '2025-01-02', usage: 4 },
    { periodStart: '2025-01-03', usage: 4 }
  ], { baselineDays: 14, spikeMultiplier: 10, minimumUsage: 3, leakDays: 3 }, 'water');
  expect(result).toHaveLength(1);
  expect(result[0].type).toBe('possible leak');
});

test('cost calculation splits an interval at tariff changes', () => {
  const start = DateTime.fromISO('2025-01-01T00:00:00Z');
  const end = DateTime.fromISO('2025-01-03T00:00:00Z');
  const cost = estimateCost([{ start, end, usage: 20, durationMs: end.toMillis() - start.toMillis() }], [
    { rate: 1, effectiveAt: '2024-01-01T00:00:00Z' },
    { rate: 2, effectiveAt: '2025-01-02T00:00:00Z' }
  ]);
  expect(cost).toBe(30);
});