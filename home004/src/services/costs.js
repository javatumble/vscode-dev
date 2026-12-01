function estimateCost(intervals, tariffs) {
  const sorted = [...tariffs].sort(
    (a, b) => Date.parse(a.effectiveAt) - Date.parse(b.effectiveAt),
  );
  let cost = 0;
  for (const interval of intervals) {
    const boundaries = sorted
      .map((tariff) => Date.parse(tariff.effectiveAt))
      .filter(
        (time) =>
          time > interval.start.toMillis() && time < interval.end.toMillis(),
      );
    const points = [
      interval.start.toMillis(),
      ...boundaries,
      interval.end.toMillis(),
    ];
    for (let index = 0; index < points.length - 1; index += 1) {
      const start = points[index];
      const active = [...sorted]
        .reverse()
        .find((tariff) => Date.parse(tariff.effectiveAt) <= start);
      if (!active) continue;
      const share = (points[index + 1] - start) / interval.durationMs;
      cost += interval.usage * share * active.rate;
    }
  }
  return cost;
}

module.exports = { estimateCost };
