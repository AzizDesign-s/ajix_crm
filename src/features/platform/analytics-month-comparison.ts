type Month = { month: string; collected: number; new_organizations: number };

export function latestCompletedMonthComparison(rows: Month[], now = new Date()) {
  const monthAt = (offset: number) => {
    const date = new Date(now);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + offset);
    return date.toISOString().slice(0, 7);
  };
  const latest = rows.filter((row) => row.month === monthAt(-1));
  const previous = rows.filter((row) => row.month === monthAt(-2));
  if (latest.length !== 1 || previous.length !== 1) return null;
  const [a] = latest,
    [b] = previous;
  if (!a || !b || ![a.collected, b.collected, a.new_organizations, b.new_organizations].every(Number.isFinite))
    return null;
  return { latest: a, previous: b };
}
