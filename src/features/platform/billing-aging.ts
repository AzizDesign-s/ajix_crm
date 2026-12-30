// Aging uses the UAE calendar date. Dates in PostgreSQL are date-only.
const day = 86_400_000;
const uaeOffset = 4 * 60 * 60 * 1000;

/** Today in the UAE. An unpaid invoice due before it is late. */
export const unpaidPastDue = (now: Date) => new Date(now.getTime() + uaeOffset).toISOString().slice(0, 10);

export function invoiceAging(value: string | undefined, now: Date) {
  const date = (daysAgo: number) => new Date(now.getTime() + uaeOffset - daysAgo * day).toISOString().slice(0, 10);
  switch (value) {
    case "current":
      return { key: value, start: date(0), end: null };
    case "1-30":
      return { key: value, start: date(30), end: date(1) };
    case "31-60":
      return { key: value, start: date(60), end: date(31) };
    case "61+":
      return { key: value, start: null, end: date(61) };
    default:
      return null;
  }
}
