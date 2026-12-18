import { z } from "zod";

const count = z.number().int().nonnegative();

export const analyticsDrilldownResult = z.object({
  workspaces: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        invoiced: z.number().finite(),
        collected: z.number().finite(),
        invoiceCount: count,
        paymentCount: count,
      }),
    )
    .max(20)
    .nullable(),
  packages: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        active: count,
        trialing: count,
      }),
    )
    .max(20),
  churn: z.object({
    cancel: count,
    graceExpired: count,
  }),
});

export type AnalyticsDrilldown = z.infer<typeof analyticsDrilldownResult>;
