import { z } from "zod";
export const dashboardComparisonKeys = ["newLeads", "convertedLeads", "wonDeals", "lostDeals"] as const;
export type DashboardComparisonKey = (typeof dashboardComparisonKeys)[number];
export function previousDashboardPeriod(from: Date, to: Date) {
  const width = to.getTime() - from.getTime();
  if (!Number.isFinite(width) || width <= 0) return null;
  const through = new Date(from.getTime() - 1);
  return { from: new Date(through.getTime() - width), to: through };
}
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export function dashboardComparisonRows(
  current: unknown,
  previous: unknown,
  allowed: readonly DashboardComparisonKey[],
) {
  const shape = z.object({
    leads: z.object({ new: count.nullish(), converted_in_period: count.nullish() }).optional(),
    deals: z.object({ won: count.nullish(), lost: count.nullish() }).optional(),
  });
  const a = shape.safeParse(current),
    b = shape.safeParse(previous);
  if (!a.success || !b.success) return [];
  const metrics = (d: z.infer<typeof shape>) => ({
    newLeads: d.leads?.new,
    convertedLeads: d.leads?.converted_in_period,
    wonDeals: d.deals?.won,
    lostDeals: d.deals?.lost,
  });
  const x = metrics(a.data),
    y = metrics(b.data);
  return allowed.flatMap((key) => {
    const current = x[key],
      previous = y[key];
    return typeof current !== "number" || typeof previous !== "number"
      ? []
      : [
          {
            key,
            current,
            previous,
            delta: current - previous,
            relativeChange: previous > 0 ? (current - previous) / previous : null,
          },
        ];
  });
}
