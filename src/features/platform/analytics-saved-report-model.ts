import { z } from "zod";
import { analyticsDateRange } from "./analytics-date-range";

export const savedAnalyticsMetrics = ["new_organizations", "invoiced", "collected"] as const;
export const savedAnalyticsDefinition = z
  .object({
    from: z.iso.date(),
    through: z.iso.date(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    metrics: z
      .array(z.enum(savedAnalyticsMetrics))
      .min(1)
      .max(3)
      .refine((values) => new Set(values).size === values.length),
  })
  .strict()
  .refine(({ from, through, currency }) => analyticsDateRange({ from, through, currency }).state === "valid");
export type SavedAnalyticsDefinition = z.infer<typeof savedAnalyticsDefinition>;
export const savedAnalyticsReport = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[^\p{Cc}]+$/u),
    definition: savedAnalyticsDefinition,
  })
  .strict();
export type SavedAnalyticsReport = z.infer<typeof savedAnalyticsReport>;
export const savedAnalyticsState = z
  .object({
    revision: z.number().int().min(0).max(2147483646),
    reports: z
      .array(savedAnalyticsReport)
      .max(5)
      .refine((r) => new Set(r.map((x) => x.name)).size === r.length),
  })
  .strict();

export function savedAnalyticsReportPath(definition: SavedAnalyticsDefinition) {
  const { metrics, ...range } = definition;
  const query = new URLSearchParams(range);
  metrics.forEach((metric) => query.append("metric", metric));
  return "/admin/analytics/range?" + query;
}
