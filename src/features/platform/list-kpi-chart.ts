const dayMs = 86_400_000;
export function metricDayWindow(now: Date) {
  const last = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { start: last - 6 * dayMs, end: last + dayMs };
}

export function countMetricDays(timestamps: readonly string[], start: number) {
  const counts = Array<number>(7).fill(0);
  for (const timestamp of timestamps) {
    const index = Math.floor((Date.parse(timestamp) - start) / dayMs);
    if (index >= 0 && index < counts.length) counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts;
}

export function sparklinePoints(values: readonly number[]) {
  const max = Math.max(1, ...values);
  return values
    .map((value, index) =>
      [((160 * index) / Math.max(1, values.length - 1)).toFixed(2), (29 - (26 * value) / max).toFixed(2)].join(","),
    )
    .join(" ");
}
