import { z } from "zod";
export const insightDays = [30, 90, 180, 365] as const;
export type InsightDays = (typeof insightDays)[number];
const count = z.number().int().nonnegative();
export const pipelineInsight = z.object({
  open_count: count,
  totals: z
    .array(z.object({ currency: z.string(), deals: count, total: z.number(), weighted: z.number().nullable() }))
    .nullable(),
  stages: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      name_ar: z.string().nullable(),
      entered: count,
      advanced: count,
      won: count,
    }),
  ),
});
export const insightPeriod = (value: string | undefined): InsightDays =>
  insightDays.find((days) => String(days) === value) ?? 90;
/** Share of deals, or null when no deal entered the stage in the period. */
export const conversionRate = (part: number, entered: number) => (entered > 0 ? part / entered : null);
