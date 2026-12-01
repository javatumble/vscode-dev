function detectAnomalies(dailyUsage, rules, utility) {
  if (dailyUsage.length < 2) return [];
  const latest = dailyUsage.at(-1);
  const history = dailyUsage.slice(
    Math.max(0, dailyUsage.length - rules.baselineDays - 1),
    -1,
  );
  if (!history.length) return [];
  const baseline =
    history.reduce((total, day) => total + day.usage, 0) / history.length;
  const anomalies = [];
  const threshold = Math.max(
    rules.minimumUsage,
    baseline * rules.spikeMultiplier,
  );
  if (latest.usage > threshold) {
    anomalies.push({
      type: "spike",
      periodStart: latest.periodStart,
      actual: latest.usage,
      threshold,
      explanation: `${latest.usage.toFixed(2)} exceeds the ${history.length}-day average of ${baseline.toFixed(2)} by the configured ${rules.spikeMultiplier}x rule.`,
    });
  }
  const recent = dailyUsage.slice(-rules.leakDays);
  if (
    utility === "water" &&
    recent.length === rules.leakDays &&
    recent.every((day) => day.usage > rules.minimumUsage)
  ) {
    anomalies.push({
      type: "possible leak",
      periodStart: recent[0].periodStart,
      actual: latest.usage,
      threshold: rules.minimumUsage,
      explanation: `Usage stayed above ${rules.minimumUsage.toFixed(2)} for ${rules.leakDays} consecutive days.`,
    });
  }
  return anomalies;
}

module.exports = { detectAnomalies };
